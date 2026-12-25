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
	root                context.Context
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
	ContainerID    string         `json:"container_id"`
	Sequence       int64          `json:"sequence"`
	StdoutOffset   int64          `json:"stdout_offset"`
	StderrOffset   int64          `json:"stderr_offset"`
	LogOrderOffset int64          `json:"log_order_offset"`
	Completed      bool           `json:"completed"`
	StopRequested  bool           `json:"stop_requested"`
	Accepted       bool           `json:"accepted"`
	Pending        []pendingEvent `json:"pending_events,omitempty"`
	mu             sync.Mutex     `json:"-"`
	saveMu         sync.Mutex     `json:"-"`
	eventMu        sync.Mutex     `json:"-"`
	abandoned      bool
	finishing      bool
	stopping       bool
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
	a.root = ctx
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
		if err := a.apiJSON(ctx, "GET", "/api/v1/agent/assignments/next"+a.preparing(), nil, &response); err != nil {
			a.log.Warn("assignment_poll_failed", "error", err)
			select {
			case <-ctx.Done():
				return nil
			case <-time.After(3 * time.Second):
				continue
			}
		}
		pause := minimumEmptyPollInterval
		if len(response.StopJobIDs) > 0 && response.Assignment == nil {
			// The server repeats a stop until the container is gone, which may
			// take its whole grace period.
			pause = time.Second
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
		remaining := pause - time.Since(started)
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
	a.mu.Lock()
	a.credential = response.Credential
	a.credentialRotatedAt = response.RotatedAt
	a.mu.Unlock()
	return nil
}

func (a *Agent) token() string {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.credential
}

// preparing tells the server which assignments are already in hand, so that a
// long image download does not hold back the next job.
func (a *Agent) preparing() string {
	a.mu.Lock()
	defer a.mu.Unlock()
	query := url.Values{}
	for _, record := range a.running {
		if record.ID != "" && len(query["preparing"]) < 100 {
			query.Add("preparing", record.ID)
		}
	}
	if len(query) == 0 {
		return ""
	}
	return "?" + query.Encode()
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
	a.launch(ctx, record)
}

func (a *Agent) launch(ctx context.Context, record *runtimeAssignment) {
	executionCtx, cancel := context.WithCancel(ctx)
	record.mu.Lock()
	record.cancel = cancel
	record.mu.Unlock()
	go func() {
		defer cancel()
		a.execute(executionCtx, record)
	}()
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
		// A container outlives its agent and still needs its inputs.
		if !inputsCleaned && a.lifetime().Err() == nil {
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
			a.fail(record, "input_materialization_failed", err)
			return
		}
		a.report(record, agentEvent{Type: "image_pull_started", Status: domain.JobPullingImage})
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
			a.fail(record, "image_pull_failed", err)
			return
		}
		a.report(record, agentEvent{Type: "image_pull_finished", Status: domain.JobStarting, ImageDigest: digest, Payload: map[string]any{"image_pull": pull}})
		if a.stopRequested(record) {
			a.completePreStartCancellation(record)
			return
		}
		containerID, err := a.docker.Create(ctx, dockerengine.CreateOptions{Name: "jobdock-" + strings.ReplaceAll(record.JobID, "-", "")[:12], JobID: record.JobID, AttemptID: record.AttemptID, Image: runtimeImage, Command: record.Spec.Command, WorkingDirectory: record.Spec.WorkingDirectory, Environment: environment, Binds: binds, CPUMillis: record.Spec.Resources.CPUMillis, CPUSet: record.CPUSet, MemoryBytes: record.Spec.Resources.MemoryBytes, GPUUUIDs: record.GPUUUIDs})
		if err != nil {
			a.fail(record, "container_create_failed", err)
			return
		}
		record.mu.Lock()
		record.ContainerID = containerID
		record.mu.Unlock()
		if err = a.save(record); err != nil {
			a.fail(record, "assignment_persist_failed", err)
			return
		}
		if err = a.retry(ctx, "accept", record.JobID, func(ctx context.Context) error {
			return a.apiJSON(ctx, "POST", "/api/v1/agent/assignments/"+record.ID+"/accept", map[string]string{"container_id": containerID}, nil)
		}); err != nil {
			a.fail(record, "assignment_accept_failed", err)
			return
		}
		record.mu.Lock()
		record.Accepted = true
		record.mu.Unlock()
		_ = a.save(record)
		if a.stopRequested(record) {
			a.completePreStartCancellation(record)
			return
		}
		if err = a.docker.Start(ctx, containerID); err != nil {
			a.fail(record, "container_start_failed", err)
			return
		}
	}
	a.report(record, agentEvent{Type: "container_started", Status: domain.JobRunning})
	exited, captured, uploaded := make(chan struct{}), make(chan struct{}), make(chan struct{})
	go func() { defer close(captured); a.captureLogs(ctx, record, logsDir, exited) }()
	go func() { defer close(uploaded); a.uploadLogs(ctx, record, logsDir, captured) }()
	telemetryCtx, stopTelemetry := context.WithCancel(ctx)
	statsDone := make(chan struct{})
	samples := &sampleQueue{}
	go func() { defer close(statsDone); a.telemetry(telemetryCtx, record, samples) }()
	exitCode, waitErr := a.waitContainer(ctx, record.ContainerID)
	close(exited)
	stopTelemetry()
	<-statsDone
	<-uploaded
	if waitErr != nil {
		a.fail(record, "container_wait_failed", waitErr)
		return
	}
	outputs, outputErr := a.uploadOutputs(ctx, record, outputDir)
	if ctx.Err() != nil {
		a.fail(record, "output_upload_interrupted", ctx.Err())
		return
	}
	if outputErr != nil {
		a.log.Warn("output_upload_incomplete", "error", outputErr, "job_id", record.JobID)
		a.report(record, agentEvent{Type: "output_upload_warning", Reason: outputErr.Error(), Payload: map[string]any{"error": outputErr.Error()}})
	}
	_ = a.sendSamples(ctx, record, samples)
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
	a.finish(record, agentEvent{Type: eventType, Status: status, ExitCode: &exitCode, Reason: reason, Payload: map[string]any{"outputs": outputs}})
}

// waitContainer returns the exit code. Restarting Docker drops the connection
// but says nothing about the container, so ask again for a while.
func (a *Agent) waitContainer(ctx context.Context, containerID string) (int, error) {
	deadline := time.Now().Add(10 * time.Minute)
	for {
		started := time.Now()
		exitCode, err := a.docker.Wait(ctx, containerID)
		if err == nil || exitCode >= 0 || ctx.Err() != nil || errors.Is(err, dockerengine.ErrNotFound) {
			return exitCode, err
		}
		if time.Since(started) > time.Minute {
			deadline = time.Now().Add(10 * time.Minute)
		}
		if time.Now().After(deadline) {
			return exitCode, err
		}
		select {
		case <-ctx.Done():
			return exitCode, ctx.Err()
		case <-time.After(2 * time.Second):
		}
	}
}

func (a *Agent) telemetry(ctx context.Context, record *runtimeAssignment, samples *sampleQueue) {
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	delayed := false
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
			sample := domain.ResourceSample{AttemptID: record.AttemptID, CapturedAt: time.Now().UTC(), CPUMillis: stats.CPUMillis, MemoryBytes: stats.MemoryBytes}
			if len(record.GPUUUIDs) > 0 {
				usage, sampleErr := a.gpu.Sample(ctx, record.GPUUUIDs)
				if sampleErr != nil {
					a.log.Warn("gpu_sample_failed", "error", sampleErr, "job_id", record.JobID)
				} else {
					sample.GPUUtilizationBasisPoints = &usage.UtilizationBasisPoints
					sample.GPUMemoryBytes = &usage.MemoryBytes
				}
			}
			samples.add(sample)
			err = a.sendSamples(ctx, record, samples)
			if err != nil && !delayed && ctx.Err() == nil {
				a.log.Warn("resource_samples_delayed", "error", err, "job_id", record.JobID)
			}
			delayed = err != nil
		}
	}
}

// uploadOutputs sends every result file. A file that cannot be stored does not
// keep the others from being saved.
func (a *Agent) uploadOutputs(ctx context.Context, record *runtimeAssignment, root string) ([]domain.OutputFile, error) {
	outputs := make([]domain.OutputFile, 0)
	var failures []error
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, walkErr error) error {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		relative, err := filepath.Rel(root, path)
		if err == nil {
			err = walkErr
		}
		if err != nil {
			failures = append(failures, fmt.Errorf("%s: %w", filepath.ToSlash(relative), err))
			if entry != nil && entry.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if entry.IsDir() || !entry.Type().IsRegular() {
			return nil
		}
		output, err := a.uploadOutput(ctx, record, path, relative)
		if err != nil {
			failures = append(failures, fmt.Errorf("%s: %w", filepath.ToSlash(relative), err))
			return nil
		}
		outputs = append(outputs, output)
		return nil
	})
	if err != nil {
		failures = append(failures, err)
	}
	if extra := len(failures) - 10; extra > 0 {
		failures = append(failures[:10], fmt.Errorf("and %d more files", extra))
	}
	return outputs, errors.Join(failures...)
}

func (a *Agent) uploadOutput(ctx context.Context, record *runtimeAssignment, path, relative string) (domain.OutputFile, error) {
	file, err := os.Open(path)
	if err != nil {
		return domain.OutputFile{}, err
	}
	defer file.Close()
	endpoint := "/api/v1/agent/jobs/" + record.JobID + "/outputs/" + escapePath(relative) + "?attempt_id=" + url.QueryEscape(record.AttemptID) + "&"
	hash := sha256.New()
	buffer := make([]byte, 1<<20)
	size, stored := int64(0), int64(0)
	for {
		count, readErr := io.ReadFull(file, buffer)
		if readErr != nil && !errors.Is(readErr, io.EOF) && !errors.Is(readErr, io.ErrUnexpectedEOF) {
			return domain.OutputFile{}, readErr
		}
		_, _ = hash.Write(buffer[:count])
		end := size + int64(count)
		// Parts stored before an interruption are read again only for the digest.
		if stored < end || end == 0 {
			if stored, err = a.uploadFrom(ctx, record.JobID, endpoint, stored, buffer[stored-size:count]); err != nil {
				return domain.OutputFile{}, err
			}
		}
		size = end
		if readErr != nil {
			break
		}
	}
	if stored != size {
		return domain.OutputFile{}, fmt.Errorf("the server holds %d bytes of a %d byte file", stored, size)
	}
	return domain.OutputFile{Path: filepath.ToSlash(relative), Size: size, SHA256: hex.EncodeToString(hash.Sum(nil))}, nil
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
	if record.stopping || record.finishing {
		record.mu.Unlock()
		return
	}
	record.StopRequested = true
	record.stopping = true
	containerID := record.ContainerID
	cancel := record.cancel
	record.mu.Unlock()
	stopped := func() { record.mu.Lock(); record.stopping = false; record.mu.Unlock() }
	_ = a.save(record)
	if containerID == "" {
		defer stopped()
		if cancel != nil {
			cancel()
			return
		}
		done := make(chan struct{})
		go func() { defer close(done); a.completePreStartCancellation(record) }()
		select {
		case <-done:
		case <-time.After(15 * time.Second): // It goes on in the background.
		}
		return
	}
	// The grace period of one job must not delay orders for the others.
	go func() {
		defer stopped()
		if err := a.docker.Stop(ctx, containerID, 30); err != nil {
			a.log.Warn("container_stop_failed", "error", err, "job_id", jobID)
		}
	}()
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
	record.StopRequested = true
	record.mu.Unlock()
	a.finish(record, agentEvent{Type: "cancelled", Status: domain.JobCancelled, Reason: "job was stopped before the container started", Payload: map[string]any{"outputs": []domain.OutputFile{}}})
}

func (a *Agent) reconcile(ctx context.Context) error {
	entries, err := os.ReadDir(filepath.Join(a.config.StateDir, "assignments"))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	containers, containersErr := a.docker.ManagedContainers(ctx)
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
		if ok && container.Labels["jobdock.attempt_id"] != record.AttemptID {
			ok = false
		}
		if count := len(record.Pending); count > 0 && record.Pending[count-1].Event.terminal() {
			// The job had ended; only its result is still to be delivered.
			record.finishing = true
			a.mu.Lock()
			a.running[record.JobID] = record
			a.mu.Unlock()
			go a.finishPending(record)
			continue
		}
		if !ok && record.Accepted && containersErr == nil {
			// Nobody else would ever report the end of this job.
			a.mu.Lock()
			a.running[record.JobID] = record
			a.mu.Unlock()
			go a.fail(record, "container_missing", errors.New("the container disappeared while the agent was not running"))
			continue
		}
		if !ok {
			// An unaccepted assignment is redelivered by the server. Waiting for
			// that authoritative copy avoids replaying a stale local attempt after
			// the job has already failed or been rerun.
			continue
		}
		record.ContainerID = container.ID
		if container.State == "created" {
			// Prepared but never started. Waiting for it would report success.
			if err := a.docker.Remove(ctx, container.ID); err != nil {
				a.log.Warn("container_remove_failed", "error", err, "job_id", record.JobID)
				continue
			}
			record.ContainerID = ""
		}
		a.mu.Lock()
		a.running[record.JobID] = record
		a.mu.Unlock()
		a.launch(ctx, record)
	}
	return nil
}

// fail ends a job after an error, unless the error only means that the agent is
// shutting down, that the job was stopped or that the server moved on.
func (a *Agent) fail(record *runtimeAssignment, eventType string, err error) {
	if a.lifetime().Err() != nil {
		a.log.Info("job_left_running", "job_id", record.JobID, "step", eventType)
		return
	}
	if a.isAbandoned(record) || attemptAbandoned(err) {
		a.log.Warn("attempt_abandoned", "error", err, "job_id", record.JobID)
		a.complete(record)
		return
	}
	record.mu.Lock()
	stoppedBeforeStart := record.StopRequested && !record.Accepted
	record.mu.Unlock()
	if stoppedBeforeStart {
		a.completePreStartCancellation(record)
		return
	}
	a.log.Error(eventType, "error", err, "job_id", record.JobID)
	a.finish(record, agentEvent{Type: eventType, Status: domain.JobFailed, Reason: err.Error()})
}
func (a *Agent) save(record *runtimeAssignment) error {
	dir := filepath.Join(a.config.StateDir, "assignments")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	record.saveMu.Lock()
	defer record.saveMu.Unlock()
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
	return a.doJSON(ctx, method, path, body, response, a.token(), nil)
}
func (a *Agent) apiJSONUnauthenticated(ctx context.Context, method, path string, body, response any) error {
	return a.doJSON(ctx, method, path, body, response, "", nil)
}
func (a *Agent) doJSON(ctx context.Context, method, path string, body, response any, credential string, header http.Header) error {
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
	for name, values := range header {
		request.Header[name] = values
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
	request.Header.Set("Authorization", "Bearer "+a.token())
	request.Header.Set("Content-Type", "application/octet-stream")
	request.Header.Set("X-JobDock-Protocol-Version", "1")
	result, err := a.http.Do(request)
	if err != nil {
		return 0, err
	}
	defer result.Body.Close()
	var response struct {
		NextOffset int64  `json:"next_offset"`
		Code       string `json:"code"`
		Detail     string `json:"detail"`
	}
	decodeErr := json.NewDecoder(io.LimitReader(result.Body, 64<<10)).Decode(&response)
	if decodeErr != nil {
		response.NextOffset = -1
	}
	if result.StatusCode < 200 || result.StatusCode >= 300 {
		failure := &apiError{StatusCode: result.StatusCode, Code: response.Code, Detail: response.Detail}
		if failure.Detail == "" {
			failure.Detail = "upload returned " + result.Status
		}
		if decodeErr == nil && failure.Code == "" && result.StatusCode == http.StatusRequestEntityTooLarge {
			return response.NextOffset, permanentError{failure} // The log limit of the server.
		}
		return response.NextOffset, failure
	}
	if decodeErr != nil {
		return 0, decodeErr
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
