package agent

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jobdock/jobdock/internal/config"
	"github.com/jobdock/jobdock/internal/dockerengine"
	"github.com/jobdock/jobdock/internal/domain"
)

var version = "dev"

func Version() string { return version }

const minimumEmptyPollInterval = 250 * time.Millisecond

type Agent struct {
	imageCacheMu        sync.Mutex
	imageLocks          map[string]*imageLock
	config              config.Agent
	log                 *slog.Logger
	docker              *dockerengine.Client
	http                *http.Client
	credential          string
	nodeID              string
	credentialRotatedAt time.Time
	mu                  sync.Mutex
	running             map[string]*runtimeAssignment
	gpu                 GPUDiscoverer
	gpuTelemetry        *gpuTelemetryBuffer
	gpuLogOnce          sync.Once
	gpuSampleErrorOnce  sync.Once
	syncing             map[string]bool
	inventoryOverride   func(context.Context) (domain.Node, error)
}

type runtimeAssignment struct {
	domain.Assignment
	ContainerID    string             `json:"container_id"`
	Sequence       int64              `json:"sequence"`
	StdoutOffset   int64              `json:"stdout_offset"`
	StderrOffset   int64              `json:"stderr_offset"`
	LogOrderOffset int64              `json:"log_order_offset"`
	LogSequence    int64              `json:"log_sequence"`
	Completed      bool               `json:"completed"`
	StopRequested  bool               `json:"stop_requested"`
	mu             sync.Mutex         `json:"-"`
	eventMu        sync.Mutex         `json:"-"`
	checkpointMu   sync.Mutex         `json:"-"`
	cancel         context.CancelFunc `json:"-"`
}

type imageLock struct {
	mu    sync.Mutex
	users int
}

type pollResponse struct {
	Assignment      *domain.Assignment      `json:"assignment"`
	StopJobIDs      []string                `json:"stop_job_ids"`
	CheckpointSyncs []domain.CheckpointSync `json:"checkpoint_syncs"`
}

type credentialState struct {
	NodeID     string    `json:"node_id"`
	Credential string    `json:"credential"`
	RotatedAt  time.Time `json:"rotated_at"`
}

type logOrderRecord struct {
	Sequence    int64  `json:"sequence"`
	Stream      string `json:"stream"`
	StartOffset int64  `json:"start_offset"`
	NextOffset  int64  `json:"next_offset"`
}

type apiError struct {
	StatusCode int
	Code       string
	Detail     string
}

func (e *apiError) Error() string {
	return fmt.Sprintf("JobDock API %d %s: %s", e.StatusCode, http.StatusText(e.StatusCode), e.Detail)
}

func New(cfg config.Agent, logger *slog.Logger) *Agent {
	return NewWithGPUDiscoverer(cfg, logger, newGPUDiscoverer())
}

func NewWithGPUDiscoverer(cfg config.Agent, logger *slog.Logger, gpu GPUDiscoverer) *Agent {
	return &Agent{config: cfg, log: logger, docker: dockerengine.New(cfg.DockerSocket), http: &http.Client{Timeout: 30 * time.Second}, running: map[string]*runtimeAssignment{}, syncing: map[string]bool{}, gpu: gpu, gpuTelemetry: newGPUTelemetryBuffer()}
}

func (a *Agent) Run(ctx context.Context) error {
	if err := os.MkdirAll(a.config.StateDir, 0o700); err != nil {
		return err
	}
	if err := os.MkdirAll(a.config.WorkspaceDir, 0o700); err != nil {
		return err
	}
	if err := a.docker.Ping(ctx); err != nil {
		return fmt.Errorf("connect to Docker Engine: %w", err)
	}
	if err := a.authenticate(ctx); err != nil {
		return err
	}
	a.log.Info("agent_authenticated", "node_id", a.nodeID)
	go a.gpuTelemetryLoop(ctx)
	go a.heartbeatLoop(ctx)
	go a.imageCacheLoop(ctx)
	if err := a.reconcile(ctx); err != nil {
		a.log.Warn("reconciliation_failed", "error", err)
	}
	return a.pollAssignments(ctx)
}

func (a *Agent) pollAssignments(ctx context.Context) error {
	for ctx.Err() == nil {
		started := time.Now()
		var response pollResponse
		if err := a.apiJSON(ctx, "GET", "/api/v1/agent/assignments/next", nil, &response); err != nil {
			a.log.Warn("assignment_poll_failed", "error", err)
			select {
			case <-ctx.Done():
				return nil
			case <-time.After(3 * time.Second):
				continue
			}
		}
		for _, jobID := range response.StopJobIDs {
			a.stop(ctx, jobID)
		}
		for _, checkpoint := range response.CheckpointSyncs {
			a.startCheckpointSync(ctx, checkpoint)
		}
		if response.Assignment != nil {
			a.startAssignment(ctx, *response.Assignment)
		}
		remaining := minimumEmptyPollInterval - time.Since(started)
		if remaining > 0 {
			timer := time.NewTimer(remaining)
			select {
			case <-ctx.Done():
				if !timer.Stop() {
					<-timer.C
				}
				return nil
			case <-timer.C:
			}
		}
	}
	return nil
}

func (a *Agent) authenticate(ctx context.Context) error {
	credentialPath := filepath.Join(a.config.StateDir, "credential.json")
	loadedSavedCredential := false
	if a.config.Token != "" {
		a.credential = a.config.Token
	}
	if a.credential == "" {
		var saved credentialState
		if data, err := os.ReadFile(credentialPath); err == nil && json.Unmarshal(data, &saved) == nil {
			a.nodeID = saved.NodeID
			a.credential = saved.Credential
			a.credentialRotatedAt = saved.RotatedAt
			loadedSavedCredential = true
		}
	}
	if a.credential != "" && a.nodeID != "" {
		if !loadedSavedCredential || a.config.EnrollmentToken == "" {
			return nil
		}
		// Installations intentionally retain state across container replacement.
		// If an operator deleted the previous node, its saved credential is
		// revoked while a new one-use enrollment token is supplied to the new
		// container. Validate before starting the background loops so that this
		// state can recover without repeatedly returning 401.
		node, err := a.inventory(ctx)
		if err != nil {
			return err
		}
		node.ID = a.nodeID
		if err = a.apiJSON(ctx, "POST", "/api/v1/agent/heartbeat", node, nil); err == nil {
			return nil
		} else if !isAPIErrorCode(err, http.StatusUnauthorized, "invalid_agent_credential") {
			// Preserve the existing offline-start behavior. The heartbeat and poll
			// loops will retry transient server and network failures.
			return nil
		}
		a.log.Warn("saved_credential_rejected", "node_id", a.nodeID, "action", "reenroll")
		a.nodeID = ""
		a.credential = ""
		a.credentialRotatedAt = time.Time{}
	}
	if a.config.EnrollmentToken == "" {
		return errors.New("agent needs JOBDOCK_ENROLLMENT_TOKEN for first enrollment")
	}
	node, err := a.inventory(ctx)
	if err != nil {
		return err
	}
	request := map[string]any{"enrollment_token": a.config.EnrollmentToken, "node": node}
	var response struct {
		NodeID          string `json:"node_id"`
		Credential      string `json:"credential"`
		ProtocolVersion int    `json:"protocol_version"`
	}
	if err = a.apiJSONUnauthenticated(ctx, "POST", "/api/v1/agent/enroll", request, &response); err != nil {
		return fmt.Errorf("enroll agent: %w", err)
	}
	a.nodeID, a.credential = response.NodeID, response.Credential
	a.credentialRotatedAt = time.Now().UTC()
	if err = a.saveCredential(); err != nil {
		return err
	}
	a.log.Info("agent_enrolled", "node_id", a.nodeID, "name", a.config.Name)
	return nil
}

func (a *Agent) inventory(ctx context.Context) (domain.Node, error) {
	if a.inventoryOverride != nil {
		return a.inventoryOverride(ctx)
	}
	info, err := a.docker.Info(ctx)
	if err != nil {
		return domain.Node{}, err
	}
	free, total := diskSpace(a.config.WorkspaceDir)
	status := domain.NodeOnline
	minimum := int64(10 << 30)
	if tenPercent := total / 10; tenPercent > minimum {
		minimum = tenPercent
	}
	if free < minimum {
		status = domain.NodeDegraded
	}
	gpus, discovery, degraded := resolveGPUInventory(ctx, a.config.GPUMode, a.gpu)
	a.gpuTelemetry.setDevices(gpus)
	a.gpuTelemetry.apply(gpus)
	a.gpuLogOnce.Do(func() {
		if discovery.Status == "available" {
			a.log.Info("gpu_discovery_ready", "count", len(gpus))
		} else if discovery.Status == "unavailable" {
			a.log.Warn("gpu_discovery_unavailable", "mode", a.config.GPUMode, "code", discovery.ErrorCode, "message", discovery.Message)
		} else {
			a.log.Info("gpu_discovery_skipped", "status", discovery.Status)
		}
	})
	if degraded {
		status = domain.NodeDegraded
	}
	packages := discoverCPUPackages()
	capabilities := []string{"host_inventory_v1"}
	if len(packages) > 0 {
		capabilities = append(capabilities, "cpu_package_affinity")
	}
	if discovery.Status == "available" {
		capabilities = append(capabilities, "gpu_window_telemetry_v1")
	}
	return domain.Node{Name: a.config.Name, Status: status, AgentVersion: version, ProtocolVersion: 1, Architecture: info.Architecture, DockerVersion: info.ServerVersion, CPUTotalMillis: int64(info.NCPU) * 1000, MemoryTotalBytes: info.MemTotal, WorkspaceTotalBytes: total, WorkspaceFreeBytes: free, Labels: a.config.Labels, Capabilities: capabilities, CPUPackages: packages, GPUs: gpus, GPUDiscovery: discovery,
		System:  domain.NodeSystemInfo{Hostname: info.Name, OperatingSystem: info.OperatingSystem, OSVersion: info.OSVersion, OSType: info.OSType, KernelVersion: info.KernelVersion, Architecture: info.Architecture},
		Runtime: domain.NodeRuntimeInfo{DockerVersion: info.ServerVersion, StorageDriver: info.Driver, CgroupDriver: info.CgroupDriver, CgroupVersion: info.CgroupVersion}}, nil
}

func (a *Agent) gpuTelemetryLoop(ctx context.Context) {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for {
		uuids := a.gpuTelemetry.deviceIDs()
		if len(uuids) > 0 {
			samples, err := a.gpu.SampleDevices(ctx, uuids)
			if err != nil {
				if ctx.Err() == nil {
					a.gpuSampleErrorOnce.Do(func() { a.log.Warn("gpu_window_sample_failed", "error", err) })
				}
			} else {
				a.gpuTelemetry.add(samples)
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (a *Agent) heartbeatLoop(ctx context.Context) {
	ticker := time.NewTicker(10 * time.Second)
	defer ticker.Stop()
	for {
		if time.Since(a.credentialRotatedAt) > 30*24*time.Hour {
			if err := a.rotateCredential(ctx); err != nil && ctx.Err() == nil {
				a.log.Warn("credential_rotation_failed", "error", err)
			}
		}
		node, err := a.inventory(ctx)
		if err == nil {
			node.ID = a.nodeID
			err = a.apiJSON(ctx, "POST", "/api/v1/agent/heartbeat", node, nil)
		}
		if err != nil && ctx.Err() == nil {
			a.log.Warn("heartbeat_failed", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (a *Agent) rotateCredential(ctx context.Context) error {
	var response credentialState
	if err := a.apiJSON(ctx, "POST", "/api/v1/agent/credential/rotate", map[string]any{}, &response); err != nil {
		return err
	}
	if response.RotatedAt.IsZero() {
		response.RotatedAt = time.Now().UTC()
	}
	if err := a.saveCredentialState(response); err != nil {
		return err
	}
	a.credential = response.Credential
	a.credentialRotatedAt = response.RotatedAt
	return nil
}
func (a *Agent) saveCredential() error {
	return a.saveCredentialState(credentialState{NodeID: a.nodeID, Credential: a.credential, RotatedAt: a.credentialRotatedAt})
}
func (a *Agent) saveCredentialState(state credentialState) error {
	data, _ := json.MarshalIndent(state, "", "  ")
	return os.WriteFile(filepath.Join(a.config.StateDir, "credential.json"), data, 0o600)
}

func (a *Agent) startAssignment(ctx context.Context, assignment domain.Assignment) {
	a.mu.Lock()
	if _, exists := a.running[assignment.JobID]; exists {
		a.mu.Unlock()
		return
	}
	record := &runtimeAssignment{Assignment: assignment, Sequence: assignment.EventSequence}
	a.running[assignment.JobID] = record
	a.mu.Unlock()
	if err := a.save(record); err != nil {
		a.log.Error("persist_assignment_failed", "error", err, "job_id", assignment.JobID)
		a.removeRunning(assignment.JobID)
		return
	}
	executionCtx, cancel := context.WithCancel(ctx)
	record.cancel = cancel
	go a.execute(executionCtx, record)
}

func (a *Agent) execute(ctx context.Context, record *runtimeAssignment) {
	jobDir := filepath.Join(a.config.WorkspaceDir, record.JobID, record.AttemptID)
	outputDir := filepath.Join(jobDir, "output")
	inputDir := filepath.Join(jobDir, "input")
	logsDir := filepath.Join(jobDir, "logs")
	secretsDir := filepath.Join(jobDir, "secrets")
	if !workspaceChild(a.config.WorkspaceDir, inputDir) {
		a.fail(record, "input_workspace_invalid", errors.New("input workspace escapes the configured job workspace"))
		return
	}
	inputsCleaned := false
	defer func() {
		if !inputsCleaned {
			if err := removeMaterializedInputs(inputDir); err != nil {
				a.log.Warn("input_cleanup_failed", "error", err, "job_id", record.JobID)
			}
		}
	}()
	for _, dir := range []string{jobDir, logsDir, secretsDir} {
		if err := os.MkdirAll(dir, 0o700); err != nil {
			a.fail(record, "workspace_create_failed", err)
			return
		}
	}
	if err := os.MkdirAll(outputDir, 0o777); err != nil {
		a.fail(record, "workspace_create_failed", err)
		return
	}
	if err := os.Chmod(outputDir, 0o777); err != nil {
		a.fail(record, "workspace_permission_failed", err)
		return
	}
	tokenFile := filepath.Join(secretsDir, "job-token")
	if err := writeReadOnlyFile(tokenFile, []byte(record.JobToken)); err != nil {
		a.fail(record, "token_write_failed", err)
		return
	}
	environment := make([]string, 0, len(record.Spec.Environment)+6)
	for key, value := range record.Spec.Environment {
		environment = append(environment, key+"="+value)
	}
	environment = append(environment, "JOBDOCK_JOB_ID="+record.JobID, "JOBDOCK_ATTEMPT_ID="+record.AttemptID, "JOBDOCK_API_URL="+a.config.ServerURL, "JOBDOCK_INPUT_DIR=/jobdock/input", "JOBDOCK_OUTPUT_DIR=/jobdock/output", "JOBDOCK_JOB_TOKEN_FILE=/run/secrets/jobdock/token")
	binds := []string{outputDir + ":/jobdock/output", inputDir + ":/jobdock/input:ro", tokenFile + ":/run/secrets/jobdock/token:ro"}
	for _, ref := range record.Spec.SecretRefs {
		value, ok := record.Secrets[ref.Name]
		if !ok {
			a.fail(record, "secret_missing", fmt.Errorf("secret %s is absent", ref.Name))
			return
		}
		if ref.Mode == "env" {
			environment = append(environment, ref.Target+"="+value)
			continue
		}
		target := safeFilename(ref.Target)
		path := filepath.Join(secretsDir, target)
		if err := writeReadOnlyFile(path, []byte(value)); err != nil {
			a.fail(record, "secret_write_failed", err)
			return
		}
		binds = append(binds, path+":/run/secrets/jobdock/"+target+":ro")
	}
	if record.ContainerID == "" {
		if err := a.materializeInputs(ctx, record.JobID, record.Spec.Inputs, inputDir); err != nil {
			if a.stopRequested(record) {
				a.completePreStartCancellation(record)
				return
			}
			a.fail(record, "input_materialization_failed", err)
			return
		}
		if !a.sendEvent(record, "image_pull_started", domain.JobPullingImage, nil, "", "", nil) {
			if a.stopRequested(record) {
				a.completePreStartCancellation(record)
			}
			return
		}
		runtimeImage := record.Spec.Image
		digest := ""
		var pull map[string]any
		var err error
		if _, _, managed, _ := domain.ParseManagedArtifactReference(record.Spec.Image); managed {
			runtimeImage, digest, pull, err = a.loadManagedArtifact(ctx, record)
		} else {
			var stats dockerengine.PullStats
			stats, err = a.docker.Pull(ctx, record.Spec.Image, record.RegistryAuth)
			if err == nil {
				pull = map[string]any{"source": "registry", "timing": stats}
				a.log.Info("image_pulled", "job_id", record.JobID, "image", record.Spec.Image, "cache", stats.Cache, "layers", stats.Layers, "cached_layers", stats.CachedLayers, "bytes", stats.DownloadedBytes, "resolve_ms", stats.ResolveMS, "download_ms", stats.DownloadMS, "extract_ms", stats.ExtractMS, "total_ms", stats.TotalMS)
				digest = a.docker.ImageDigest(ctx, record.Spec.Image)
			}
		}
		if err != nil {
			if a.stopRequested(record) {
				a.completePreStartCancellation(record)
				return
			}
			a.fail(record, "image_pull_failed", err)
			return
		}
		if a.stopRequested(record) {
			a.completePreStartCancellation(record)
			return
		}
		if !a.sendEvent(record, "image_pull_finished", domain.JobStarting, nil, "", digest, map[string]any{"image_pull": pull}) {
			if a.stopRequested(record) {
				a.completePreStartCancellation(record)
			}
			return
		}
		if a.stopRequested(record) {
			a.completePreStartCancellation(record)
			return
		}
		containerID, err := a.docker.Create(ctx, dockerengine.CreateOptions{Name: "jobdock-" + strings.ReplaceAll(record.JobID, "-", "")[:12], JobID: record.JobID, AttemptID: record.AttemptID, Image: runtimeImage, Command: record.Spec.Command, WorkingDirectory: record.Spec.WorkingDirectory, Environment: environment, Binds: binds, CPUMillis: record.Spec.Resources.CPUMillis, CPUSet: record.CPUSet, MemoryBytes: record.Spec.Resources.MemoryBytes, GPUUUIDs: record.GPUUUIDs})
		if err != nil {
			if a.stopRequested(record) {
				a.completePreStartCancellation(record)
				return
			}
			a.fail(record, "container_create_failed", err)
			return
		}
		record.mu.Lock()
		record.ContainerID = containerID
		stopRequested := record.StopRequested
		record.mu.Unlock()
		if err = a.save(record); err != nil {
			a.fail(record, "assignment_persist_failed", err)
			return
		}
		if stopRequested {
			_ = a.docker.Remove(context.Background(), containerID)
			a.completePreStartCancellation(record)
			return
		}
		if err = a.apiJSON(ctx, "POST", "/api/v1/agent/assignments/"+record.ID+"/accept", map[string]string{"container_id": containerID}, nil); err != nil {
			a.fail(record, "assignment_accept_failed", err)
			return
		}
		if err = a.docker.Start(ctx, containerID); err != nil {
			a.fail(record, "container_start_failed", err)
			return
		}
	}
	if !a.sendEvent(record, "container_started", domain.JobRunning, nil, "", "", nil) {
		return
	}
	logDone := make(chan struct{})
	go func() { defer close(logDone); a.streamLogs(ctx, record, logsDir) }()
	telemetryCtx, stopTelemetry := context.WithCancel(ctx)
	statsDone := make(chan struct{})
	go func() { defer close(statsDone); a.telemetry(telemetryCtx, record) }()
	exitCode, waitErr := a.docker.Wait(ctx, record.ContainerID)
	stopTelemetry()
	<-statsDone
	<-logDone
	if waitErr != nil {
		a.fail(record, "container_wait_failed", waitErr)
		return
	}
	outputs, outputErr := a.uploadOutputs(ctx, record, outputDir)
	if outputErr != nil {
		a.log.Warn("output_upload_incomplete", "error", outputErr, "job_id", record.JobID)
		_ = a.sendEvent(record, "output_upload_warning", "", nil, outputErr.Error(), "", map[string]any{})
	}
	// A terminal event is the externally visible completion boundary. Remove the
	// immutable materialization before publishing it so a completed attempt never
	// leaves readable input data in the agent workspace, even if the agent exits
	// immediately after acknowledging the event.
	if err := removeMaterializedInputs(inputDir); err != nil {
		a.fail(record, "input_cleanup_failed", err)
		return
	}
	inputsCleaned = true
	status := domain.JobSucceeded
	eventType := "completed"
	reason := ""
	record.mu.Lock()
	stopRequested := record.StopRequested
	record.mu.Unlock()
	if stopRequested {
		status = domain.JobCancelled
		eventType = "cancelled"
		reason = "job was stopped by request"
	} else if exitCode != 0 {
		status = domain.JobFailed
		eventType = "failed"
		reason = fmt.Sprintf("container exited with code %d", exitCode)
	}
	_ = a.sendEvent(record, eventType, status, &exitCode, reason, "", map[string]any{"outputs": outputs})
	record.Completed = true
	_ = a.save(record)
	_ = a.docker.Remove(context.Background(), record.ContainerID)
	a.removeRunning(record.JobID)
}

func (a *Agent) streamLogs(ctx context.Context, record *runtimeAssignment, logsDir string) {
	stdoutRedactor, stderrRedactor := newRedactor(record.Secrets), newRedactor(record.Secrets)
	files := map[string]*os.File{}
	for _, stream := range []string{"stdout", "stderr", ".order"} {
		file, err := os.OpenFile(filepath.Join(logsDir, stream+".log"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
		if err != nil {
			return
		}
		files[stream] = file
		defer file.Close()
	}
	_ = a.docker.Logs(ctx, record.ContainerID, func(stream string, payload []byte) error {
		redactor := stdoutRedactor
		if stream == "stderr" {
			redactor = stderrRedactor
		}
		safe := redactor.Push(payload)
		if len(safe) == 0 {
			return nil
		}
		return a.appendOrderedLog(ctx, record, files[stream], files[".order"], stream, safe, logsDir)
	})
	for _, item := range []struct {
		stream   string
		redactor *streamRedactor
	}{{"stdout", stdoutRedactor}, {"stderr", stderrRedactor}} {
		stream, redactor := item.stream, item.redactor
		if tail := redactor.Flush(); len(tail) > 0 {
			_ = a.appendOrderedLog(ctx, record, files[stream], files[".order"], stream, tail, logsDir)
		}
		_ = a.syncLog(ctx, record, stream, filepath.Join(logsDir, stream+".log"))
	}
}

func (a *Agent) appendOrderedLog(ctx context.Context, record *runtimeAssignment, streamFile, orderFile *os.File, stream string, data []byte, logsDir string) error {
	info, err := streamFile.Stat()
	if err != nil {
		return err
	}
	start := info.Size()
	if _, err = streamFile.Write(data); err != nil {
		return err
	}
	record.mu.Lock()
	record.LogSequence++
	order := logOrderRecord{Sequence: record.LogSequence, Stream: stream, StartOffset: start, NextOffset: start + int64(len(data))}
	record.mu.Unlock()
	encoded, err := json.Marshal(order)
	if err != nil {
		return err
	}
	encoded = append(encoded, '\n')
	if _, err = orderFile.Write(encoded); err != nil {
		return err
	}
	// Persist both pieces locally before either upload. If connectivity fails,
	// the next frame resumes the stream first and then publishes every pending
	// order record, so no emitted frame disappears from the combined timeline.
	if err = a.syncLog(ctx, record, stream, filepath.Join(logsDir, stream+".log")); err != nil {
		return err
	}
	return a.syncLog(ctx, record, ".order", filepath.Join(logsDir, ".order.log"))
}

func (a *Agent) syncLog(ctx context.Context, record *runtimeAssignment, stream, path string) error {
	record.mu.Lock()
	offset := record.StdoutOffset
	if stream == "stderr" {
		offset = record.StderrOffset
	} else if stream == ".order" {
		offset = record.LogOrderOffset
	}
	record.mu.Unlock()
	file, err := os.Open(path)
	if err != nil {
		return err
	}
	defer file.Close()
	if _, err = file.Seek(offset, io.SeekStart); err != nil {
		return err
	}
	buffer := make([]byte, 256<<10)
	for {
		count, readErr := file.Read(buffer)
		if count > 0 {
			next, uploadErr := a.uploadBinary(ctx, "PUT", fmt.Sprintf("/api/v1/agent/jobs/%s/logs/%s?attempt_id=%s&offset=%d", record.JobID, stream, url.QueryEscape(record.AttemptID), offset), bytes.NewReader(buffer[:count]))
			if uploadErr != nil {
				return uploadErr
			}
			offset = next
			record.mu.Lock()
			if stream == "stdout" {
				record.StdoutOffset = offset
			} else if stream == "stderr" {
				record.StderrOffset = offset
			} else {
				record.LogOrderOffset = offset
			}
			record.mu.Unlock()
			_ = a.save(record)
		}
		if errors.Is(readErr, io.EOF) {
			return nil
		}
		if readErr != nil {
			return readErr
		}
	}
}

func (a *Agent) telemetry(ctx context.Context, record *runtimeAssignment) {
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			stats, err := a.docker.Stats(ctx, record.ContainerID)
			if err != nil {
				if ctx.Err() != nil {
					return
				}
				a.log.Warn("resource_sample_failed", "error", err, "job_id", record.JobID)
				continue
			}
			sample := domain.ResourceSample{AttemptID: record.AttemptID, CPUMillis: stats.CPUMillis, MemoryBytes: stats.MemoryBytes}
			if len(record.GPUUUIDs) > 0 {
				usage, sampleErr := a.gpu.Sample(ctx, record.GPUUUIDs)
				if sampleErr != nil {
					a.log.Warn("gpu_sample_failed", "error", sampleErr, "job_id", record.JobID)
				} else {
					sample.GPUUtilizationBasisPoints = &usage.UtilizationBasisPoints
					sample.GPUMemoryBytes = &usage.MemoryBytes
				}
			}
			uploadCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
			err = a.apiJSON(uploadCtx, "POST", "/api/v1/agent/jobs/"+record.JobID+"/telemetry", sample, nil)
			cancel()
			if err != nil {
				a.log.Warn("resource_sample_upload_failed", "error", err, "job_id", record.JobID)
			}
		}
	}
}

func (a *Agent) uploadOutputs(ctx context.Context, record *runtimeAssignment, root string) ([]domain.OutputFile, error) {
	outputs := make([]domain.OutputFile, 0)
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if entry.IsDir() {
			return nil
		}
		info, err := entry.Info()
		if err != nil {
			return err
		}
		if !info.Mode().IsRegular() {
			return nil
		}
		relative, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		file, err := os.Open(path)
		if err != nil {
			return err
		}
		defer file.Close()
		offset := int64(0)
		hash := sha256.New()
		buffer := make([]byte, 1<<20)
		for {
			count, readErr := file.Read(buffer)
			if count > 0 {
				_, _ = hash.Write(buffer[:count])
				endpoint := "/api/v1/agent/jobs/" + record.JobID + "/outputs/" + strings.ReplaceAll(url.PathEscape(filepath.ToSlash(relative)), "%2F", "/") + "?attempt_id=" + url.QueryEscape(record.AttemptID) + "&offset=" + strconv.FormatInt(offset, 10)
				next, uploadErr := a.uploadBinary(ctx, "PUT", endpoint, bytes.NewReader(buffer[:count]))
				if uploadErr != nil {
					return uploadErr
				}
				offset = next
			}
			if errors.Is(readErr, io.EOF) {
				break
			}
			if readErr != nil {
				return readErr
			}
		}
		outputs = append(outputs, domain.OutputFile{Path: filepath.ToSlash(relative), Size: info.Size(), SHA256: hex.EncodeToString(hash.Sum(nil))})
		return nil
	})
	return outputs, err
}

func (a *Agent) startCheckpointSync(ctx context.Context, item domain.CheckpointSync) {
	a.mu.Lock()
	record := a.running[item.JobID]
	if record == nil || a.syncing[item.ID] {
		a.mu.Unlock()
		return
	}
	a.syncing[item.ID] = true
	a.mu.Unlock()
	go func() {
		defer func() { a.mu.Lock(); delete(a.syncing, item.ID); a.mu.Unlock() }()
		record.checkpointMu.Lock()
		defer record.checkpointMu.Unlock()
		root := filepath.Join(a.config.WorkspaceDir, record.JobID, record.AttemptID, "output")
		files, err := a.uploadCheckpoint(ctx, item, root)
		if err != nil {
			a.log.Warn("checkpoint_sync_failed", "error", err, "job_id", item.JobID, "sync_id", item.ID)
			return
		}
		body := map[string]any{"files": files}
		for _, delay := range []time.Duration{0, time.Second, 2 * time.Second, 5 * time.Second} {
			if delay > 0 {
				select {
				case <-ctx.Done():
					return
				case <-time.After(delay):
				}
			}
			requestCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
			err = a.apiJSON(requestCtx, "POST", "/api/v1/agent/checkpoint-syncs/"+item.ID+"/complete", body, nil)
			cancel()
			if err == nil {
				return
			}
		}
		a.log.Warn("checkpoint_confirmation_failed", "error", err, "job_id", item.JobID, "sync_id", item.ID)
	}()
}

func (a *Agent) uploadCheckpoint(ctx context.Context, item domain.CheckpointSync, root string) ([]domain.CheckpointFile, error) {
	manifest := make([]domain.CheckpointFile, 0)
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, walkErr error) error {
		if errors.Is(walkErr, os.ErrNotExist) {
			return nil
		}
		if walkErr != nil {
			return walkErr
		}
		if entry.IsDir() {
			return nil
		}
		info, err := entry.Info()
		if err != nil {
			return err
		}
		if !info.Mode().IsRegular() {
			return nil
		}
		relative, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		file, err := os.Open(path)
		if err != nil {
			return err
		}
		defer file.Close()
		offset := int64(0)
		buffer := make([]byte, 1<<20)
		for offset < info.Size() {
			if _, err = file.Seek(offset, io.SeekStart); err != nil {
				return err
			}
			want := int64(len(buffer))
			if remaining := info.Size() - offset; remaining < want {
				want = remaining
			}
			count, readErr := io.ReadFull(file, buffer[:want])
			if readErr != nil {
				return readErr
			}
			endpoint := "/api/v1/agent/checkpoint-syncs/" + item.ID + "/files/" + strings.ReplaceAll(url.PathEscape(filepath.ToSlash(relative)), "%2F", "/") + "?offset=" + strconv.FormatInt(offset, 10)
			var next int64
			var uploadErr error
			for attempt, delay := range []time.Duration{0, time.Second, 2 * time.Second, 5 * time.Second, 10 * time.Second} {
				if delay > 0 {
					select {
					case <-ctx.Done():
						return ctx.Err()
					case <-time.After(delay):
					}
				}
				uploadCtx, cancel := context.WithTimeout(ctx, 20*time.Second)
				next, uploadErr = a.uploadBinary(uploadCtx, "PUT", endpoint, bytes.NewReader(buffer[:count]))
				cancel()
				if uploadErr == nil || next > offset {
					break
				}
				if attempt == 4 {
					return uploadErr
				}
			}
			if next <= offset || next > info.Size() {
				return fmt.Errorf("invalid checkpoint offset %d for %s", next, relative)
			}
			offset = next
		}
		after, err := os.Stat(path)
		if err != nil {
			return err
		}
		if after.Size() != info.Size() || !after.ModTime().Equal(info.ModTime()) {
			return fmt.Errorf("checkpoint file changed during sync: %s", relative)
		}
		manifest = append(manifest, domain.CheckpointFile{Path: filepath.ToSlash(relative), Size: info.Size()})
		return nil
	})
	return manifest, err
}

func (a *Agent) stop(ctx context.Context, jobID string) {
	a.mu.Lock()
	record := a.running[jobID]
	a.mu.Unlock()
	if record == nil {
		record = a.loadAssignment(jobID)
	}
	if record == nil {
		return
	}
	record.mu.Lock()
	if record.Completed {
		record.mu.Unlock()
		return
	}
	record.StopRequested = true
	containerID := record.ContainerID
	cancel := record.cancel
	record.mu.Unlock()
	_ = a.save(record)
	if containerID == "" {
		if cancel != nil {
			cancel()
			return
		}
		a.completePreStartCancellation(record)
		return
	}
	if err := a.docker.Stop(ctx, containerID, 30); err != nil {
		a.log.Warn("container_stop_failed", "error", err, "job_id", jobID)
	}
}

func (a *Agent) loadAssignment(jobID string) *runtimeAssignment {
	if jobID == "" || filepath.Base(jobID) != jobID {
		return nil
	}
	data, err := os.ReadFile(filepath.Join(a.config.StateDir, "assignments", jobID+".json"))
	if err != nil {
		return nil
	}
	record := &runtimeAssignment{}
	if json.Unmarshal(data, record) != nil || record.JobID != jobID {
		return nil
	}
	return record
}

func (a *Agent) stopRequested(record *runtimeAssignment) bool {
	record.mu.Lock()
	defer record.mu.Unlock()
	return record.StopRequested
}

func (a *Agent) completePreStartCancellation(record *runtimeAssignment) {
	record.mu.Lock()
	if record.Completed {
		record.mu.Unlock()
		return
	}
	record.StopRequested = true
	record.mu.Unlock()
	if !a.sendEvent(record, "cancelled", domain.JobCancelled, nil, "job was stopped before the container started", "", map[string]any{"outputs": []domain.OutputFile{}}) {
		return
	}
	record.mu.Lock()
	record.Completed = true
	record.mu.Unlock()
	_ = a.save(record)
	a.removeRunning(record.JobID)
}

func (a *Agent) reconcile(ctx context.Context) error {
	entries, err := os.ReadDir(filepath.Join(a.config.StateDir, "assignments"))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	containers, _ := a.docker.ManagedContainers(ctx)
	byJob := map[string]dockerengine.Container{}
	for _, container := range containers {
		byJob[container.Labels["jobdock.job_id"]] = container
	}
	for _, entry := range entries {
		if entry.IsDir() || filepath.Ext(entry.Name()) != ".json" {
			continue
		}
		data, readErr := os.ReadFile(filepath.Join(a.config.StateDir, "assignments", entry.Name()))
		if readErr != nil {
			continue
		}
		record := &runtimeAssignment{}
		if json.Unmarshal(data, record) != nil || record.Completed {
			continue
		}
		container, ok := byJob[record.JobID]
		if !ok {
			// An unaccepted assignment is redelivered by the server. Waiting for
			// that authoritative copy avoids replaying a stale local attempt after
			// the job has already failed or been rerun.
			continue
		}
		record.ContainerID = container.ID
		a.mu.Lock()
		a.running[record.JobID] = record
		a.mu.Unlock()
		executionCtx, cancel := context.WithCancel(ctx)
		record.cancel = cancel
		go a.execute(executionCtx, record)
	}
	return nil
}

func (a *Agent) sendEvent(record *runtimeAssignment, eventType string, status domain.JobStatus, exitCode *int, reason, imageDigest string, payload map[string]any) bool {
	record.eventMu.Lock()
	defer record.eventMu.Unlock()
	record.mu.Lock()
	sequence := record.Sequence + 1
	record.mu.Unlock()
	body := map[string]any{"attempt_id": record.AttemptID, "sequence": sequence, "type": eventType, "status": status, "exit_code": exitCode, "reason": reason, "image_digest": imageDigest, "payload": payload}
	var err error
	for _, delay := range []time.Duration{0, time.Second, 2 * time.Second, 5 * time.Second, 10 * time.Second} {
		if delay > 0 {
			time.Sleep(delay)
		}
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		err = a.apiJSON(ctx, "POST", "/api/v1/agent/jobs/"+record.JobID+"/events", body, nil)
		cancel()
		if err == nil {
			break
		}
	}
	if err != nil {
		a.log.Warn("event_upload_failed", "error", err, "job_id", record.JobID, "event", eventType)
		return false
	}
	record.mu.Lock()
	record.Sequence = sequence
	record.mu.Unlock()
	_ = a.save(record)
	return true
}
func (a *Agent) fail(record *runtimeAssignment, eventType string, err error) {
	a.log.Error(eventType, "error", err, "job_id", record.JobID)
	if a.sendEvent(record, eventType, domain.JobFailed, nil, err.Error(), "", nil) {
		record.mu.Lock()
		record.Completed = true
		record.mu.Unlock()
		_ = a.save(record)
	}
	if record.ContainerID != "" {
		_ = a.docker.Remove(context.Background(), record.ContainerID)
	}
	a.removeRunning(record.JobID)
}
func (a *Agent) save(record *runtimeAssignment) error {
	dir := filepath.Join(a.config.StateDir, "assignments")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	record.mu.Lock()
	data, err := json.MarshalIndent(record, "", "  ")
	record.mu.Unlock()
	if err != nil {
		return err
	}
	temporary, err := os.CreateTemp(dir, "assignment-*.tmp")
	if err != nil {
		return err
	}
	if err = temporary.Chmod(0o600); err == nil {
		_, err = temporary.Write(data)
	}
	closeErr := temporary.Close()
	if err == nil {
		err = closeErr
	}
	if err != nil {
		os.Remove(temporary.Name())
		return err
	}
	return os.Rename(temporary.Name(), filepath.Join(dir, record.JobID+".json"))
}
func (a *Agent) removeRunning(jobID string) { a.mu.Lock(); delete(a.running, jobID); a.mu.Unlock() }

func (a *Agent) apiJSON(ctx context.Context, method, path string, body, response any) error {
	return a.doJSON(ctx, method, path, body, response, a.credential)
}
func (a *Agent) apiJSONUnauthenticated(ctx context.Context, method, path string, body, response any) error {
	return a.doJSON(ctx, method, path, body, response, "")
}
func (a *Agent) doJSON(ctx context.Context, method, path string, body, response any, credential string) error {
	var reader io.Reader
	if body != nil {
		data, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reader = bytes.NewReader(data)
	}
	request, err := http.NewRequestWithContext(ctx, method, a.config.ServerURL+path, reader)
	if err != nil {
		return err
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-JobDock-Protocol-Version", "1")
	if credential != "" {
		request.Header.Set("Authorization", "Bearer "+credential)
	}
	result, err := a.http.Do(request)
	if err != nil {
		return err
	}
	defer result.Body.Close()
	if result.StatusCode < 200 || result.StatusCode >= 300 {
		return readAPIError(result)
	}
	if response != nil {
		return json.NewDecoder(result.Body).Decode(response)
	}
	return nil
}
func (a *Agent) uploadBinary(ctx context.Context, method, path string, body io.Reader) (int64, error) {
	request, err := http.NewRequestWithContext(ctx, method, a.config.ServerURL+path, body)
	if err != nil {
		return 0, err
	}
	request.Header.Set("Authorization", "Bearer "+a.credential)
	request.Header.Set("Content-Type", "application/octet-stream")
	request.Header.Set("X-JobDock-Protocol-Version", "1")
	result, err := a.http.Do(request)
	if err != nil {
		return 0, err
	}
	defer result.Body.Close()
	var response struct {
		NextOffset int64 `json:"next_offset"`
	}
	if decodeErr := json.NewDecoder(result.Body).Decode(&response); decodeErr != nil {
		return 0, decodeErr
	}
	if result.StatusCode < 200 || result.StatusCode >= 300 {
		return response.NextOffset, fmt.Errorf("upload returned %s", result.Status)
	}
	return response.NextOffset, nil
}

func writeReadOnlyFile(path string, data []byte) error {
	temporary, err := os.CreateTemp(filepath.Dir(path), ".jobdock-secret-*")
	if err != nil {
		return err
	}
	temporaryPath := temporary.Name()
	defer os.Remove(temporaryPath)
	if err = temporary.Chmod(0o600); err == nil {
		_, err = temporary.Write(data)
	}
	if err == nil {
		err = temporary.Sync()
	}
	if closeErr := temporary.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	if err = os.Chmod(temporaryPath, 0o444); err != nil {
		return err
	}
	if err = os.Rename(temporaryPath, path); err == nil {
		return nil
	}
	// Windows cannot atomically replace an existing file. The official agent is
	// Linux-only, but this fallback keeps local cross-platform tests meaningful.
	if removeErr := os.Remove(path); removeErr != nil && !errors.Is(removeErr, os.ErrNotExist) {
		return err
	}
	return os.Rename(temporaryPath, path)
}
func readAPIError(response *http.Response) error {
	data, _ := io.ReadAll(io.LimitReader(response.Body, 64<<10))
	detail := strings.TrimSpace(string(data))
	var problem struct {
		Code   string `json:"code"`
		Detail string `json:"detail"`
	}
	if json.Unmarshal(data, &problem) == nil {
		if problem.Detail != "" {
			detail = problem.Detail
		}
	}
	return &apiError{StatusCode: response.StatusCode, Code: problem.Code, Detail: detail}
}

func isAPIErrorCode(err error, status int, code string) bool {
	var apiErr *apiError
	return errors.As(err, &apiErr) && apiErr.StatusCode == status && apiErr.Code == code
}
func safeFilename(value string) string {
	value = filepath.Base(value)
	value = strings.ReplaceAll(value, "..", "")
	if value == "" || value == "." {
		return "secret"
	}
	return value
}
