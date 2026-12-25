package agent

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jobdock/jobdock/internal/config"
	"github.com/jobdock/jobdock/internal/domain"
)

// fakeEngine runs one scripted container whose log can be replayed.
type fakeEngine struct {
	mu        sync.Mutex
	changed   *sync.Cond
	state     string // "", created, running or exited
	frames    [][2]string
	starts    int
	labels    map[string]string
	dropLogs  int // log connections to cut after their first frame
	logsAsked int
}

func newFakeEngine() *fakeEngine {
	engine := &fakeEngine{}
	engine.changed = sync.NewCond(&engine.mu)
	return engine
}

func (e *fakeEngine) update(change func()) {
	e.mu.Lock()
	change()
	e.mu.Unlock()
	e.changed.Broadcast()
}
func (e *fakeEngine) print(stream, text string) {
	e.update(func() { e.frames = append(e.frames, [2]string{stream, text}) })
}
func (e *fakeEngine) current() string { e.mu.Lock(); defer e.mu.Unlock(); return e.state }

func (e *fakeEngine) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch path := r.URL.Path; {
	case path == "/images/create":
		_, _ = io.WriteString(w, `{"status":"done"}`)
	case strings.HasPrefix(path, "/images/"):
		_, _ = io.WriteString(w, `{"Id":"sha256:image","RepoDigests":[]}`)
	case path == "/containers/create":
		var body struct{ Labels map[string]string }
		_ = json.NewDecoder(r.Body).Decode(&body)
		e.update(func() { e.state, e.labels, e.frames = "created", body.Labels, nil })
		w.WriteHeader(http.StatusCreated)
		_, _ = io.WriteString(w, `{"Id":"container"}`)
	case path == "/containers/json":
		e.mu.Lock()
		defer e.mu.Unlock()
		items := []map[string]any{}
		if e.state != "" {
			items = append(items, map[string]any{"Id": "container", "State": e.state, "Labels": e.labels})
		}
		_ = json.NewEncoder(w).Encode(items)
	case strings.HasSuffix(path, "/start"):
		e.update(func() { e.state = "running"; e.starts++ })
		w.WriteHeader(http.StatusNoContent)
	case strings.HasSuffix(path, "/wait"):
		w.(http.Flusher).Flush()
		e.await(r.Context(), func() bool { return e.state != "running" })
		_, _ = io.WriteString(w, `{"StatusCode":0}`)
	case strings.HasSuffix(path, "/logs"):
		e.mu.Lock()
		e.logsAsked++
		drop := e.dropLogs > 0
		e.dropLogs--
		e.mu.Unlock()
		for sent := 0; e.await(r.Context(), func() bool { return len(e.frames) > sent || e.state != "running" }); sent++ {
			e.mu.Lock()
			if len(e.frames) <= sent {
				e.mu.Unlock()
				return
			}
			frame := e.frames[sent]
			e.mu.Unlock()
			header := make([]byte, 8)
			header[0] = 1
			if frame[0] == "stderr" {
				header[0] = 2
			}
			binary.BigEndian.PutUint32(header[4:], uint32(len(frame[1])))
			_, _ = w.Write(append(header, frame[1]...))
			w.(http.Flusher).Flush()
			if drop {
				return
			}
		}
	case r.Method == http.MethodDelete:
		e.update(func() { e.state = "" })
		w.WriteHeader(http.StatusNoContent)
	default:
		http.NotFound(w, r)
	}
}

func (e *fakeEngine) await(ctx context.Context, ready func() bool) bool {
	stop := context.AfterFunc(ctx, e.changed.Broadcast)
	defer stop()
	e.mu.Lock()
	defer e.mu.Unlock()
	for !ready() && ctx.Err() == nil {
		e.changed.Wait()
	}
	return ctx.Err() == nil
}

// fakeServer stores what the agent sends and can be taken down.
type fakeServer struct {
	mu       sync.Mutex
	down     bool
	rejected int
	loseAck  bool
	files    map[string][]byte
	events   []agentEvent
	ages     []int64
	reject   string
}

func (s *fakeServer) set(change func()) { s.mu.Lock(); change(); s.mu.Unlock() }

func (s *fakeServer) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.down {
		s.rejected++
		http.Error(w, "<html>bad gateway</html>", http.StatusBadGateway)
		return
	}
	switch {
	case strings.HasSuffix(r.URL.Path, "/events"):
		if s.reject != "" {
			w.WriteHeader(http.StatusConflict)
			_, _ = io.WriteString(w, `{"code":"`+s.reject+`","detail":"rejected"}`)
			return
		}
		var event agentEvent
		_ = json.NewDecoder(r.Body).Decode(&event)
		age, _ := strconv.ParseInt(r.Header.Get("X-JobDock-Report-Age-Ms"), 10, 64)
		s.events, s.ages = append(s.events, event), append(s.ages, age)
		w.WriteHeader(http.StatusNoContent)
	case r.Method == http.MethodPut:
		offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))
		stored, status := s.files[r.URL.Path], http.StatusOK
		if offset != len(stored) {
			status = http.StatusConflict
		} else {
			data, _ := io.ReadAll(r.Body)
			stored = append(stored, data...)
			s.files[r.URL.Path] = stored
			if s.loseAck { // Stored, but the reply never arrives.
				s.loseAck = false
				http.Error(w, "timeout", http.StatusGatewayTimeout)
				return
			}
		}
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(map[string]int{"next_offset": len(stored)})
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func (s *fakeServer) statuses() (result []domain.JobStatus) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, event := range s.events {
		result = append(result, event.Status)
	}
	return result
}

type outageLab struct {
	engine *fakeEngine
	server *fakeServer
	config config.Agent
}

func newOutageLab(t *testing.T) *outageLab {
	t.Helper()
	lab := &outageLab{engine: newFakeEngine(), server: &fakeServer{files: map[string][]byte{}}}
	socketDir, err := os.MkdirTemp("", "jd")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(socketDir) })
	socket := filepath.Join(socketDir, "d.sock")
	listener, err := net.Listen("unix", socket)
	if err != nil {
		t.Skipf("unix sockets are unavailable: %v", err)
	}
	docker := &http.Server{Handler: lab.engine}
	go func() { _ = docker.Serve(listener) }()
	t.Cleanup(func() { _ = docker.Close() })
	server := httptest.NewServer(lab.server)
	t.Cleanup(server.Close)
	lab.config = config.Agent{ServerURL: server.URL, DockerSocket: socket, StateDir: t.TempDir(), WorkspaceDir: t.TempDir()}
	return lab
}

func (l *outageLab) agent(t *testing.T) (*Agent, context.CancelFunc) {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	agent := New(l.config, slog.New(slog.NewTextHandler(io.Discard, nil)))
	agent.root, agent.credential, agent.nodeID = ctx, "credential", "node"
	t.Cleanup(func() { cancel(); time.Sleep(50 * time.Millisecond) })
	return agent, cancel
}

const labJob, labAttempt = "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222"

func labAssignment() domain.Assignment {
	return domain.Assignment{ID: "assignment", JobID: labJob, AttemptID: labAttempt, Spec: domain.JobSpec{Image: "alpine", Command: []string{"true"}}}
}

func eventually(t *testing.T, what string, ready func() bool) {
	t.Helper()
	for deadline := time.Now().Add(20 * time.Second); time.Now().Before(deadline); time.Sleep(20 * time.Millisecond) {
		if ready() {
			return
		}
	}
	t.Fatalf("timed out waiting for %s", what)
}

func (l *outageLab) finished(t *testing.T) {
	t.Helper()
	eventually(t, "the job to be closed", func() bool {
		if l.engine.current() != "" {
			return false
		}
		// Windows cannot replace a file while it is being read.
		time.Sleep(200 * time.Millisecond)
		data, _ := os.ReadFile(filepath.Join(l.config.StateDir, "assignments", labJob+".json"))
		record := &runtimeAssignment{}
		return json.Unmarshal(data, record) == nil && record.Completed
	})
}

func (l *outageLab) stored(name string) string {
	l.server.mu.Lock()
	defer l.server.mu.Unlock()
	return string(l.server.files["/api/v1/agent/jobs/"+labJob+"/"+name])
}

func (l *outageLab) checkOrder(t *testing.T, want string) {
	t.Helper()
	var combined strings.Builder
	streams := map[string]string{"stdout": l.stored("logs/stdout"), "stderr": l.stored("logs/stderr")}
	for index, line := range strings.Split(strings.TrimSpace(l.stored("logs/.order")), "\n") {
		var item logOrderRecord
		if err := json.Unmarshal([]byte(line), &item); err != nil || item.Sequence != int64(index+1) {
			t.Fatalf("order record %d is %q: %v", index+1, line, err)
		}
		combined.WriteString(streams[item.Stream][item.StartOffset:item.NextOffset])
	}
	if combined.String() != want {
		t.Fatalf("combined log = %q, want %q", combined.String(), want)
	}
}

func TestJobAndItsResultSurviveAServerOutage(t *testing.T) {
	t.Parallel()
	lab := newOutageLab(t)
	agent, _ := lab.agent(t)
	agent.startAssignment(agent.root, labAssignment())
	eventually(t, "the container", func() bool { return lab.engine.current() == "running" && len(lab.server.statuses()) == 3 })
	lab.engine.print("stdout", "epoch 1\n")
	eventually(t, "the first line", func() bool { return lab.stored("logs/stdout") == "epoch 1\n" })

	lab.server.set(func() { lab.server.down = true })
	output := filepath.Join(lab.config.WorkspaceDir, labJob, labAttempt, "output")
	large := strings.Repeat("weights!", 200_000) // Larger than one upload part.
	for name, content := range map[string]string{"model.pt": large, "empty.txt": ""} {
		if err := os.WriteFile(filepath.Join(output, name), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	lab.engine.print("stderr", "warning\n")
	lab.engine.print("stdout", "epoch 2\n")
	lab.engine.update(func() { lab.engine.state = "exited" })
	eventually(t, "a failed delivery", func() bool { lab.server.mu.Lock(); defer lab.server.mu.Unlock(); return lab.server.rejected > 1 })
	if lab.engine.current() != "exited" {
		t.Fatal("the container was given up before its result was delivered")
	}
	lab.server.set(func() { lab.server.down, lab.server.loseAck = false, true })

	lab.finished(t)
	lab.checkOrder(t, "epoch 1\nwarning\nepoch 2\n")
	if lab.stored("outputs/model.pt") != large {
		t.Fatal("the result file is incomplete")
	}
	last := lab.server.events[len(lab.server.events)-1]
	if last.Status != domain.JobSucceeded || last.ExitCode == nil || *last.ExitCode != 0 || len(last.Payload["outputs"].([]any)) != 2 {
		t.Fatalf("final event: %#v", last)
	}
	for index, event := range lab.server.events {
		if event.Sequence != int64(index+1) {
			t.Fatalf("event %d has sequence %d", index, event.Sequence)
		}
	}
}

func TestRestartedAgentTakesOverARunningContainer(t *testing.T) {
	t.Parallel()
	lab := newOutageLab(t)
	first, shutdown := lab.agent(t)
	first.startAssignment(first.root, labAssignment())
	eventually(t, "the container", func() bool { return lab.engine.current() == "running" })
	lab.engine.print("stdout", "one\n")
	lab.engine.print("stderr", "two\n")
	eventually(t, "both lines", func() bool { return strings.Count(lab.stored("logs/.order"), "\n") == 2 })
	shutdown()
	time.Sleep(200 * time.Millisecond)
	if lab.engine.current() != "running" {
		t.Fatal("stopping the agent ended the job")
	}

	lab.engine.print("stdout", "three\n")
	second, _ := lab.agent(t)
	if err := second.reconcile(second.root); err != nil {
		t.Fatal(err)
	}
	eventually(t, "the third line", func() bool { return strings.HasSuffix(lab.stored("logs/stdout"), "three\n") })
	lab.engine.update(func() { lab.engine.state = "exited" })
	lab.finished(t)
	lab.checkOrder(t, "one\ntwo\nthree\n")
	statuses := lab.server.statuses()
	for _, status := range statuses {
		if status == domain.JobFailed {
			t.Fatalf("restarting the agent failed the job: %v", statuses)
		}
	}
	if statuses[len(statuses)-1] != domain.JobSucceeded || lab.engine.starts != 1 {
		t.Fatalf("statuses=%v starts=%d", statuses, lab.engine.starts)
	}
}

func TestUndeliveredResultIsSentAfterRestart(t *testing.T) {
	t.Parallel()
	lab := newOutageLab(t)
	first, shutdown := lab.agent(t)
	first.startAssignment(first.root, labAssignment())
	eventually(t, "the container", func() bool { return lab.engine.current() == "running" && len(lab.server.statuses()) == 3 })
	record := first.running[labJob]
	lab.server.set(func() { lab.server.down = true })
	go first.finish(record, agentEvent{Type: "completed", Status: domain.JobSucceeded})
	eventually(t, "a failed delivery", func() bool { lab.server.mu.Lock(); defer lab.server.mu.Unlock(); return lab.server.rejected > 0 })
	shutdown()
	time.Sleep(1200 * time.Millisecond)
	lab.server.set(func() { lab.server.down = false })
	second, _ := lab.agent(t)
	if err := second.reconcile(second.root); err != nil {
		t.Fatal(err)
	}
	lab.finished(t)
	statuses := lab.server.statuses()
	if len(statuses) != 4 || statuses[3] != domain.JobSucceeded || lab.server.ages[3] < 1000 {
		t.Fatalf("statuses=%v ages=%v", statuses, lab.server.ages)
	}
}

func TestPreparedContainerIsNotMistakenForAFinishedOne(t *testing.T) {
	t.Parallel()
	lab := newOutageLab(t)
	lab.engine.state = "created"
	lab.engine.labels = map[string]string{"jobdock.job_id": labJob, "jobdock.attempt_id": labAttempt}
	agent, _ := lab.agent(t)
	if err := agent.save(&runtimeAssignment{Assignment: labAssignment(), ContainerID: "container"}); err != nil {
		t.Fatal(err)
	}
	if err := agent.reconcile(agent.root); err != nil {
		t.Fatal(err)
	}
	eventually(t, "the container to start", func() bool { return lab.engine.current() == "running" })
	lab.engine.update(func() { lab.engine.state = "exited" })
	lab.finished(t)
}

func TestVanishedContainerIsReported(t *testing.T) {
	t.Parallel()
	lab := newOutageLab(t)
	agent, _ := lab.agent(t)
	if err := agent.save(&runtimeAssignment{Assignment: labAssignment(), ContainerID: "container", Accepted: true}); err != nil {
		t.Fatal(err)
	}
	if err := agent.reconcile(agent.root); err != nil {
		t.Fatal(err)
	}
	lab.finished(t)
	if statuses := lab.server.statuses(); len(statuses) != 1 || statuses[0] != domain.JobFailed {
		t.Fatalf("statuses=%v", statuses)
	}
}

func TestAbandonedAttemptIsStopped(t *testing.T) {
	t.Parallel()
	lab := newOutageLab(t)
	lab.server.reject = "stale_attempt"
	agent, _ := lab.agent(t)
	agent.startAssignment(agent.root, labAssignment())
	lab.finished(t)
}

func TestDroppedLogConnectionIsReopened(t *testing.T) {
	t.Parallel()
	lab := newOutageLab(t)
	lab.engine.dropLogs = 1
	agent, _ := lab.agent(t)
	agent.startAssignment(agent.root, labAssignment())
	eventually(t, "the container", func() bool { return lab.engine.current() == "running" })
	lab.engine.print("stdout", "one\n")
	lab.engine.print("stdout", "two\n")
	eventually(t, "both lines", func() bool { return lab.stored("logs/stdout") == "one\ntwo\n" })
	lab.engine.update(func() { lab.engine.state = "exited" })
	lab.finished(t)
	lab.checkOrder(t, "one\ntwo\n")
}

func TestLocalLogsRepairAnInterruptedWrite(t *testing.T) {
	directory := t.TempDir()
	write := func(name, text string) {
		if err := os.WriteFile(filepath.Join(directory, name+".log"), []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write("stdout", "one\ntw")
	write("stderr", "")
	write(".order", `{"sequence":1,"stream":"stdout","start_offset":0,"next_offset":4}`+"\n"+`{"seq`)
	logs, err := openLocalLogs(directory)
	if err != nil {
		t.Fatal(err)
	}
	for _, text := range []string{"one\n", "two\n"} { // Docker replays everything.
		if err = logs.append("stdout", []byte(text)); err != nil {
			t.Fatal(err)
		}
	}
	logs.Close()
	stdout, _ := os.ReadFile(filepath.Join(directory, "stdout.log"))
	order, _ := os.ReadFile(filepath.Join(directory, ".order.log"))
	if string(stdout) != "one\ntwo\n" || !strings.HasSuffix(string(order), `{"sequence":2,"stream":"stdout","start_offset":4,"next_offset":8}`+"\n") || strings.Count(string(order), "\n") != 2 {
		t.Fatalf("stdout=%q order=%q", stdout, order)
	}
}

func TestPermanentFailure(t *testing.T) {
	for name, test := range map[string]struct {
		err  error
		want bool
	}{
		"network":        {io.ErrUnexpectedEOF, false},
		"proxy page":     {&apiError{StatusCode: 404}, false},
		"bad gateway":    {&apiError{StatusCode: 502}, false},
		"credential":     {&apiError{StatusCode: 401, Code: "invalid_agent_credential"}, false},
		"rate limit":     {&apiError{StatusCode: 429, Code: "rate_limited"}, false},
		"stale attempt":  {&apiError{StatusCode: 409, Code: "stale_attempt"}, true},
		"database error": {&apiError{StatusCode: 500, Code: "database_error"}, false},
		"local":          {permanentError{io.ErrShortWrite}, true},
	} {
		if permanentFailure(test.err) != test.want {
			t.Errorf("%s: want %t", name, test.want)
		}
	}
}
