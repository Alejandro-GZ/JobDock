package agent

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/jobdock/jobdock/internal/domain"
)

// Everything a job reports is written to this computer first and sent from
// there in the background. A restart of the server, a network cut or a slow
// link therefore delays reports but never stops the job or loses its result.

const (
	firstRetryDelay   = time.Second
	maxRetryDelay     = 30 * time.Second
	logSyncInterval   = 500 * time.Millisecond
	maxServerFailures = 30 * time.Minute
	maxPendingSamples = 720 // One hour of samples, one every five seconds.
	transferStall     = 2 * time.Minute
)

// errAbandoned means that the server no longer wants this attempt.
var errAbandoned = errors.New("the server no longer tracks this job attempt")

// errServerBehind means that the server has less of a file than it confirmed,
// for example because it was restored from a backup.
var errServerBehind = errors.New("the server lost part of the file")

type permanentError struct{ error }

func (e permanentError) Unwrap() error { return e.error }

// agentEvent is a lifecycle report that the server has not acknowledged yet.
type agentEvent struct {
	AttemptID   string           `json:"attempt_id"`
	Sequence    int64            `json:"sequence"`
	Type        string           `json:"type"`
	Status      domain.JobStatus `json:"status"`
	ExitCode    *int             `json:"exit_code"`
	Reason      string           `json:"reason"`
	ImageDigest string           `json:"image_digest"`
	Payload     map[string]any   `json:"payload"`
}

type pendingEvent struct {
	Event agentEvent `json:"event"`
	At    time.Time  `json:"at"`
}

func (e agentEvent) terminal() bool {
	return e.Status == domain.JobSucceeded || e.Status == domain.JobFailed || e.Status == domain.JobCancelled
}

// permanentFailure tells answers that will not change from outages. Only JobDock
// itself sends an error code: a 404 page of a proxy whose server is restarting
// is one more outage.
func permanentFailure(err error) bool {
	var permanent permanentError
	if errors.As(err, &permanent) {
		return true
	}
	var response *apiError
	if !errors.As(err, &response) || response.Code == "" {
		return false
	}
	switch response.StatusCode {
	case http.StatusUnauthorized, http.StatusRequestTimeout, http.StatusTooEarly, http.StatusTooManyRequests:
		return false
	}
	return response.StatusCode >= 400 && response.StatusCode < 500
}

func attemptAbandoned(err error) bool {
	var response *apiError
	if !errors.As(err, &response) {
		return false
	}
	return response.Code == "stale_attempt" || response.Code == "forbidden" || response.Code == "not_found"
}

// retry repeats a request until it succeeds, its answer is final or ctx ends.
// An unreachable server is waited for without limit. A server that answers but
// keeps failing on this request gets half an hour.
func (a *Agent) retry(ctx context.Context, operation, jobID string, call func(context.Context) error) error {
	delay := firstRetryDelay
	var failingSince time.Time
	for warned := false; ; warned = true {
		err := call(ctx)
		if err == nil || permanentFailure(err) {
			return err
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		var response *apiError
		if errors.As(err, &response) && response.Code != "" && response.StatusCode != http.StatusServiceUnavailable {
			if failingSince.IsZero() {
				failingSince = time.Now()
			} else if time.Since(failingSince) > maxServerFailures {
				return err
			}
		} else {
			failingSince = time.Time{}
		}
		if !warned {
			a.log.Warn("delivery_delayed", "operation", operation, "job_id", jobID, "error", err)
		}
		timer := time.NewTimer(delay)
		select {
		case <-ctx.Done():
			timer.Stop()
			return ctx.Err()
		case <-timer.C:
		}
		delay = min(delay*2, maxRetryDelay)
	}
}

// lifetime ends when the agent shuts down, not when one job is stopped.
func (a *Agent) lifetime() context.Context {
	if a.root == nil {
		return context.Background()
	}
	return a.root
}

// report stores the event and delivers it in the background, in order.
func (a *Agent) report(record *runtimeAssignment, event agentEvent) {
	a.enqueue(record, event)
	go func() { _ = a.deliverEvents(a.lifetime(), record) }()
}

func (a *Agent) enqueue(record *runtimeAssignment, event agentEvent) {
	record.mu.Lock()
	record.Sequence++
	event.AttemptID, event.Sequence = record.AttemptID, record.Sequence
	record.Pending = append(record.Pending, pendingEvent{Event: event, At: time.Now().UTC()})
	record.mu.Unlock()
	if err := a.save(record); err != nil {
		a.log.Error("persist_event_failed", "error", err, "job_id", record.JobID, "event", event.Type)
	}
}

func (a *Agent) deliverEvents(ctx context.Context, record *runtimeAssignment) error {
	record.eventMu.Lock()
	defer record.eventMu.Unlock()
	for {
		record.mu.Lock()
		if record.abandoned {
			record.mu.Unlock()
			return errAbandoned
		}
		if len(record.Pending) == 0 {
			record.mu.Unlock()
			return nil
		}
		event, at := record.Pending[0].Event, record.Pending[0].At
		record.mu.Unlock()
		err := a.retry(ctx, "event "+event.Type, record.JobID, func(ctx context.Context) error {
			requestCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
			defer cancel()
			return a.reportJSON(requestCtx, "/api/v1/agent/jobs/"+record.JobID+"/events", event, at)
		})
		if ctx.Err() != nil && err != nil {
			return ctx.Err()
		}
		if err != nil && event.terminal() && !permanentFailure(err) {
			continue // However long the server needs, the result has to arrive.
		}
		if attemptAbandoned(err) {
			a.log.Warn("attempt_abandoned", "error", err, "job_id", record.JobID)
			record.mu.Lock()
			record.abandoned = true
			record.Pending = nil
			cancel := record.cancel
			record.mu.Unlock()
			if cancel != nil {
				cancel()
			}
			return errAbandoned
		}
		if err != nil {
			a.log.Warn("event_rejected", "error", err, "job_id", record.JobID, "event", event.Type)
			if event.terminal() && !isAPIErrorCode(err, http.StatusConflict, "conflict") {
				// Keep the result for the next start: without it the job would
				// look alive forever.
				return err
			}
		}
		record.mu.Lock()
		record.Pending = record.Pending[1:]
		record.mu.Unlock()
		_ = a.save(record)
	}
}

// finish delivers the final event of a job. Only once the server has it are the
// container and the local record given up.
func (a *Agent) finish(record *runtimeAssignment, event agentEvent) {
	record.mu.Lock()
	closed := record.Completed || record.finishing
	record.finishing = true
	record.mu.Unlock()
	if closed {
		return
	}
	a.enqueue(record, event)
	a.finishPending(record)
}

func (a *Agent) finishPending(record *runtimeAssignment) {
	if err := a.deliverEvents(a.lifetime(), record); err != nil && !errors.Is(err, errAbandoned) {
		if a.lifetime().Err() == nil {
			a.log.Error("result_undelivered", "error", err, "job_id", record.JobID)
			a.removeRunning(record.JobID)
		}
		return // Delivered after the next start.
	}
	a.complete(record)
}

func (a *Agent) complete(record *runtimeAssignment) {
	record.mu.Lock()
	record.Completed = true
	containerID := record.ContainerID
	record.mu.Unlock()
	_ = a.save(record)
	if containerID != "" {
		if err := a.docker.Remove(context.Background(), containerID); err != nil {
			a.log.Warn("container_remove_failed", "error", err, "job_id", record.JobID)
		}
	}
	a.removeRunning(record.JobID)
}

func (a *Agent) isAbandoned(record *runtimeAssignment) bool {
	record.mu.Lock()
	defer record.mu.Unlock()
	return record.abandoned
}

// uploadFrom sends data, which starts at position start of a remote file, and
// returns once the server stored all of it. The server knows best how much it
// has: after a lost reply it answers with its own offset.
func (a *Agent) uploadFrom(ctx context.Context, jobID, endpoint string, start int64, data []byte) (int64, error) {
	offset, end := start, start+int64(len(data))
	for first := true; first || offset < end; first = false {
		var next int64
		err := a.retry(ctx, "upload", jobID, func(ctx context.Context) error {
			var err error
			next, err = a.uploadBinary(ctx, "PUT", endpoint+fmt.Sprintf("offset=%d", offset), bytes.NewReader(data[offset-start:]))
			var response *apiError
			if errors.As(err, &response) && response.StatusCode == http.StatusConflict && response.Code == "" && next >= 0 {
				return nil
			}
			return err
		})
		if err != nil {
			return offset, err
		}
		if next < offset || (next == offset && offset < end) {
			return next, fmt.Errorf("%w: it has %d bytes, not %d", errServerBehind, next, offset)
		}
		offset = next
		if offset > end {
			return offset, nil
		}
	}
	return offset, nil
}

// uploadLogs follows the local log files until the container is done, then
// sends the rest. It never makes the container or its log reader wait.
func (a *Agent) uploadLogs(ctx context.Context, record *runtimeAssignment, logsDir string, written <-chan struct{}) {
	ticker := time.NewTicker(logSyncInterval)
	defer ticker.Stop()
	for {
		last := false
		select {
		case <-ctx.Done():
			return
		case <-written:
			last = true
		case <-ticker.C:
		}
		// Streams go before their order records, which point into them.
		for _, stream := range []string{"stdout", "stderr", ".order"} {
			if err := a.syncLog(ctx, record, stream, filepath.Join(logsDir, stream+".log")); err != nil {
				if ctx.Err() != nil {
					return
				}
				if !errors.Is(err, os.ErrNotExist) {
					a.log.Warn("log_upload_stopped", "error", err, "job_id", record.JobID, "stream", stream)
					return
				}
			}
		}
		if last {
			return
		}
	}
}

func (a *Agent) syncLog(ctx context.Context, record *runtimeAssignment, stream, path string) error {
	record.mu.Lock()
	target := &record.StdoutOffset
	if stream == "stderr" {
		target = &record.StderrOffset
	} else if stream == ".order" {
		target = &record.LogOrderOffset
	}
	offset := *target
	record.mu.Unlock()
	file, err := os.Open(path)
	if err != nil {
		return err
	}
	defer file.Close()
	endpoint := fmt.Sprintf("/api/v1/agent/jobs/%s/logs/%s?attempt_id=%s&", record.JobID, stream, url.QueryEscape(record.AttemptID))
	buffer := make([]byte, 256<<10)
	rewound := false
	for sent := false; ; sent = true {
		count, readErr := file.ReadAt(buffer, offset)
		if count > 0 {
			next, uploadErr := a.uploadFrom(ctx, record.JobID, endpoint, offset, buffer[:count])
			offset = next
			record.mu.Lock()
			*target = offset
			record.mu.Unlock()
			if errors.Is(uploadErr, errServerBehind) && !rewound {
				rewound = true // The local file still has all of it.
				continue
			}
			if uploadErr != nil {
				return uploadErr
			}
		}
		if count == 0 || readErr != nil {
			if sent || count > 0 {
				_ = a.save(record)
			}
			if readErr == nil || errors.Is(readErr, io.EOF) {
				return nil
			}
			return readErr
		}
	}
}

// localLogs appends the output of a container to the files of its attempt.
// Docker replays a container's log from the beginning, so after a restart the
// part that is already on disk is skipped.
type localLogs struct {
	files map[string]*os.File
	sizes map[string]int64
	skip  map[string]int64
	next  int64
}

func openLocalLogs(logsDir string) (*localLogs, error) {
	logs := &localLogs{files: map[string]*os.File{}, sizes: map[string]int64{}, skip: map[string]int64{}}
	for _, stream := range []string{"stdout", "stderr", ".order"} {
		file, err := os.OpenFile(filepath.Join(logsDir, stream+".log"), os.O_CREATE|os.O_RDWR, 0o600)
		if err != nil {
			logs.Close()
			return nil, err
		}
		logs.files[stream] = file
	}
	// An interrupted write leaves output without its order record, or half a
	// record. Cut back to the last complete one; Docker still has the rest.
	data, err := io.ReadAll(logs.files[".order"])
	if err != nil {
		logs.Close()
		return nil, err
	}
	complete := int64(0)
	for len(data) > 0 {
		index := bytes.IndexByte(data, '\n')
		var item logOrderRecord
		if index < 0 || json.Unmarshal(data[:index], &item) != nil {
			break
		}
		complete += int64(index + 1)
		data = data[index+1:]
		logs.sizes[item.Stream] = item.NextOffset
		logs.next = item.Sequence
	}
	logs.sizes[".order"] = complete
	for stream, file := range logs.files {
		if info, err := file.Stat(); err != nil || info.Size() < logs.sizes[stream] {
			// Output is missing: start over. The server recognises what it has.
			logs.sizes, logs.next = map[string]int64{}, 0
			break
		}
	}
	for stream, file := range logs.files {
		err := file.Truncate(logs.sizes[stream])
		if err != nil {
			logs.Close()
			return nil, err
		}
		logs.skip[stream] = logs.sizes[stream]
	}
	return logs, nil
}

func (l *localLogs) Close() {
	for _, file := range l.files {
		_ = file.Close()
	}
}

func (l *localLogs) append(stream string, data []byte) error {
	if skip := min(l.skip[stream], int64(len(data))); skip > 0 {
		l.skip[stream] -= skip
		data = data[skip:]
	}
	if len(data) == 0 {
		return nil
	}
	start := l.sizes[stream]
	if _, err := l.files[stream].WriteAt(data, start); err != nil {
		return err
	}
	l.next++
	encoded, err := json.Marshal(logOrderRecord{Sequence: l.next, Stream: stream, StartOffset: start, NextOffset: start + int64(len(data))})
	if err != nil {
		return err
	}
	encoded = append(encoded, '\n')
	if _, err = l.files[".order"].WriteAt(encoded, l.sizes[".order"]); err != nil {
		return err
	}
	l.sizes[stream] += int64(len(data))
	l.sizes[".order"] += int64(len(encoded))
	return nil
}

// captureLogs copies the container's output to disk until the container ends.
// A dropped connection to Docker is opened again.
func (a *Agent) captureLogs(ctx context.Context, record *runtimeAssignment, logsDir string, exited <-chan struct{}) {
	for failures := 0; ctx.Err() == nil; {
		err := a.captureLogsOnce(ctx, record, logsDir, exited)
		if ctx.Err() != nil {
			return
		}
		select {
		case <-exited:
			if err == nil {
				return
			}
			if failures++; failures >= 5 {
				a.log.Warn("log_capture_incomplete", "error", err, "job_id", record.JobID)
				return
			}
		default:
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Second):
		}
	}
}

func (a *Agent) captureLogsOnce(ctx context.Context, record *runtimeAssignment, logsDir string, exited <-chan struct{}) error {
	logs, err := openLocalLogs(logsDir)
	if err != nil {
		return err
	}
	defer logs.Close()
	redactors := map[string]*streamRedactor{"stdout": newRedactor(record.Secrets), "stderr": newRedactor(record.Secrets)}
	if err = a.docker.Logs(ctx, record.ContainerID, func(stream string, payload []byte) error {
		return logs.append(stream, redactors[stream].Push(payload))
	}); err != nil {
		return err
	}
	// What the redactor holds back may be the start of a secret, so it is only
	// written once nothing can follow it.
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-exited:
	case <-time.After(5 * time.Second):
		return errors.New("the log stream ended before the container")
	}
	for _, stream := range []string{"stdout", "stderr"} {
		if err = logs.append(stream, redactors[stream].Flush()); err != nil {
			return err
		}
	}
	return nil
}

// sampleQueue keeps resource samples taken while the server is unreachable.
type sampleQueue struct{ items []domain.ResourceSample }

func (q *sampleQueue) add(sample domain.ResourceSample) {
	q.items = append(q.items, sample)
	if extra := len(q.items) - maxPendingSamples; extra > 0 {
		q.items = append(q.items[:0], q.items[extra:]...)
	}
}

func (a *Agent) sendSamples(ctx context.Context, record *runtimeAssignment, queue *sampleQueue) error {
	for len(queue.items) > 0 {
		requestCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
		err := a.reportJSON(requestCtx, "/api/v1/agent/jobs/"+record.JobID+"/telemetry", queue.items[0], queue.items[0].CapturedAt)
		cancel()
		if err != nil && !permanentFailure(err) {
			return err
		}
		queue.items = queue.items[1:]
	}
	return nil
}

// reportJSON sends a report about something that happened at the given time. Its
// age, unlike the time itself, does not depend on both clocks agreeing.
func (a *Agent) reportJSON(ctx context.Context, path string, body any, at time.Time) error {
	header := http.Header{}
	if age := time.Since(at); !at.IsZero() && age > time.Second {
		header.Set("X-JobDock-Report-Age-Ms", strconv.FormatInt(age.Milliseconds(), 10))
	}
	return a.doJSON(ctx, "POST", path, body, nil, a.token(), header)
}

// stallGuard cancels a transfer that stops moving. Large files have no total
// time limit, since they may legitimately take hours.
type stallGuard struct {
	source  io.Reader
	timer   *time.Timer
	failure error
}

// newStallGuard also limits the wait for the first answer.
func newStallGuard(cancel context.CancelFunc) *stallGuard {
	return &stallGuard{timer: time.AfterFunc(transferStall, cancel)}
}

func (g *stallGuard) Read(data []byte) (int, error) {
	g.timer.Reset(transferStall)
	count, err := g.source.Read(data)
	if err != nil && !errors.Is(err, io.EOF) {
		g.failure = err
	}
	g.timer.Stop() // The time until the next read belongs to the consumer.
	return count, err
}

// transferClient has no total timeout; use it with a stallGuard.
func (a *Agent) transferClient() *http.Client {
	client := *a.http
	client.Timeout = 0
	return &client
}

func escapePath(relative string) string {
	return strings.ReplaceAll(url.PathEscape(filepath.ToSlash(relative)), "%2F", "/")
}
