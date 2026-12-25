package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/jobdock/jobdock/internal/auth"
	"github.com/jobdock/jobdock/internal/config"
	"github.com/jobdock/jobdock/internal/domain"
	"github.com/jobdock/jobdock/internal/filestore"
	"github.com/jobdock/jobdock/internal/ids"
	"github.com/jobdock/jobdock/internal/secretbox"
	"github.com/jobdock/jobdock/internal/store"
)

func TestAgentLongPollAnswersAtOnceAndLateReportsKeepTheirTime(t *testing.T) {
	ctx, root := context.Background(), t.TempDir()
	repository, err := store.Open(root + "/jobdock.db")
	if err != nil {
		t.Fatal(err)
	}
	defer repository.Close()
	owner := createSeriesUser(t, repository, "poll-owner")
	now := time.Now().UTC()
	node := domain.Node{ID: ids.New(), Name: "node", Status: domain.NodeOnline, ProtocolVersion: 1, CPUTotalMillis: 4000, MemoryTotalBytes: 8 << 30, Labels: map[string]string{}, LastHeartbeat: now, CreatedAt: now}
	if err = repository.UpsertNode(ctx, node, auth.TokenHash("credential")); err != nil {
		t.Fatal(err)
	}
	files, _ := filestore.New(root, 1<<20, 1<<20, 1<<20)
	box, _ := secretbox.New(bytes.Repeat([]byte{3}, 32))
	server := httptest.NewServer(New(config.Server{AllowInsecureHTTP: true}, repository, files, box, slog.New(slog.NewTextHandler(io.Discard, nil))).Handler())
	defer server.Close()
	call := func(method, path, body string, age string) (int, []byte) {
		request, _ := http.NewRequest(method, server.URL+"/api/v1/agent"+path, strings.NewReader(body))
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("Authorization", "Bearer credential")
		request.Header.Set("X-JobDock-Protocol-Version", "1")
		if age != "" {
			request.Header.Set("X-JobDock-Report-Age-Ms", age)
		}
		response, requestErr := http.DefaultClient.Do(request)
		if requestErr != nil {
			t.Error(requestErr)
			return 0, nil
		}
		defer response.Body.Close()
		data, _ := io.ReadAll(response.Body)
		return response.StatusCode, data
	}

	type answer struct {
		at   time.Time
		data []byte
	}
	answers := make(chan answer, 1)
	go func() {
		_, data := call(http.MethodGet, "/assignments/next", "", "")
		answers <- answer{time.Now(), data}
	}()
	time.Sleep(300 * time.Millisecond) // The poll is waiting by now.
	job := domain.Job{ID: ids.New(), OwnerID: owner.ID, Spec: domain.JobSpec{Name: "job", Image: "alpine", Command: []string{"true"}, Resources: domain.Resources{CPUMillis: 100, MemoryBytes: 1024}}, Status: domain.JobQueued, DesiredStatus: domain.JobRunning, ObservedStatus: domain.JobQueued, CreatedAt: now}
	if err = repository.CreateJob(ctx, job); err != nil {
		t.Fatal(err)
	}
	assignmentID := ids.New()
	token, err := box.Encrypt([]byte("job-token"), []byte("assignment/"+assignmentID))
	if err != nil {
		t.Fatal(err)
	}
	attemptID := ids.New()
	if err = repository.ReserveJob(ctx, job.ID, node.ID, attemptID, assignmentID, "hash", token, nil); err != nil {
		t.Fatal(err)
	}
	reserved := time.Now()
	select {
	case received := <-answers:
		var poll struct {
			Assignment *domain.Assignment `json:"assignment"`
		}
		if err = json.Unmarshal(received.data, &poll); err != nil || poll.Assignment == nil || poll.Assignment.JobID != job.ID {
			t.Fatalf("poll answered %s", received.data)
		}
		if delay := received.at.Sub(reserved); delay > 400*time.Millisecond {
			t.Errorf("the node waited %v for its job", delay)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("the poll did not answer")
	}

	if err = repository.UpdateJobStatus(ctx, job.ID, domain.JobLost, nil, "", ""); err != nil {
		t.Fatal(err)
	}
	status := func() domain.JobStatus { stored, _ := repository.Job(ctx, job.ID); return stored.Status }
	sample := `{"attempt_id":"` + attemptID + `","cpu_millis":10,"memory_bytes":10}`
	if code, data := call(http.MethodPost, "/jobs/"+job.ID+"/telemetry", sample, "600000"); code != http.StatusNoContent || status() != domain.JobLost {
		t.Fatalf("a late sample revived the job: %d %s %s", code, data, status())
	}
	if code, data := call(http.MethodPost, "/jobs/"+job.ID+"/telemetry", sample, ""); code != http.StatusNoContent || status() != domain.JobRunning {
		t.Fatalf("a fresh sample did not revive the job: %d %s %s", code, data, status())
	}
	samples, _, err := repository.ResourceSamples(ctx, job.ID, attemptID, now.Add(-time.Hour), now.Add(time.Hour), 5, 100)
	if err != nil || len(samples) != 2 || samples[1].CapturedAt.Sub(samples[0].CapturedAt) < 9*time.Minute {
		t.Fatalf("samples=%#v error=%v", samples, err)
	}

	if code, data := call(http.MethodPost, "/jobs/"+job.ID+"/events", `{"attempt_id":"`+attemptID+`","sequence":9,"type":"completed","status":"SUCCEEDED","exit_code":0,"payload":{"outputs":[]}}`, "7200000"); code != http.StatusNoContent {
		t.Fatalf("event: %d %s", code, data)
	}
	stored, err := repository.Job(ctx, job.ID)
	if err != nil || stored.FinishedAt == nil || time.Since(*stored.FinishedAt) < 119*time.Minute {
		t.Fatalf("finished at %v (%v)", stored.FinishedAt, err)
	}
}
