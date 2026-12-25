package cli_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jobdock/jobdock/internal/auth"
	"github.com/jobdock/jobdock/internal/cli"
	"github.com/jobdock/jobdock/internal/config"
	"github.com/jobdock/jobdock/internal/domain"
	"github.com/jobdock/jobdock/internal/filestore"
	"github.com/jobdock/jobdock/internal/httpapi"
	"github.com/jobdock/jobdock/internal/ids"
	"github.com/jobdock/jobdock/internal/secretbox"
	"github.com/jobdock/jobdock/internal/store"
)

type dashboardFixture struct {
	t                   *testing.T
	url, job, emptyJob  string
	writer, reader, out string // token files
}

// newDashboardFixture runs the real API so the CLI and server contracts are tested together.
func newDashboardFixture(t *testing.T) *dashboardFixture {
	t.Helper()
	ctx, root, now := context.Background(), t.TempDir(), time.Now().UTC()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	repository, err := store.Open(filepath.Join(root, "jobdock.db"))
	must(err)
	t.Cleanup(func() { repository.Close() })
	user := func(name string) domain.User {
		item := domain.User{ID: ids.New(), Username: name, Role: domain.RoleMember, CreatedAt: now}
		must(repository.CreateUser(ctx, item, "unused"))
		return item
	}
	owner, stranger := user("owner"), user("stranger")
	job := func() domain.Job {
		item := domain.Job{ID: ids.New(), OwnerID: owner.ID, Spec: domain.JobSpec{Name: "training", Image: "alpine", Command: []string{"true"}, Resources: domain.Resources{CPUMillis: 100, MemoryBytes: 1024}}, Status: domain.JobQueued, DesiredStatus: domain.JobRunning, ObservedStatus: domain.JobQueued, CreatedAt: now}
		must(repository.CreateJob(ctx, item))
		return item
	}
	training, empty := job(), job()
	node := domain.Node{ID: ids.New(), Name: "node", Status: domain.NodeOnline, ProtocolVersion: 1, CPUTotalMillis: 4000, MemoryTotalBytes: 8 << 30, Labels: map[string]string{}, LastHeartbeat: now, CreatedAt: now}
	must(repository.UpsertNode(ctx, node, auth.TokenHash("node-token")))
	attempt := ids.New()
	_, err = repository.DB().ExecContext(ctx, `INSERT INTO job_attempts(id,job_id,attempt_number,node_id,assignment_id,status,job_token_hash,created_at) VALUES(?,?,1,?,?,?,?,?)`, attempt, training.ID, node.ID, ids.New(), "RUNNING", auth.TokenHash("job-token"), now.Format(time.RFC3339Nano))
	must(err)
	_, err = repository.DB().ExecContext(ctx, `UPDATE jobs SET assigned_node_id=?,attempt_id=?,status='RUNNING' WHERE id=?`, node.ID, attempt, training.ID)
	must(err)
	files, err := filestore.New(root, 1<<20, 1<<20, 1<<20)
	must(err)
	box, err := secretbox.New(bytes.Repeat([]byte{7}, 32))
	must(err)
	server := httptest.NewServer(httpapi.New(config.Server{AllowInsecureHTTP: true, SessionTTL: time.Hour}, repository, files, box, slog.New(slog.NewTextHandler(io.Discard, nil))).Handler())
	t.Cleanup(server.Close)
	request, _ := http.NewRequest(http.MethodPost, server.URL+"/api/v1/job-context/observability/manifest", strings.NewReader(`{"version":1,"sources":[{"name":"train_loss","type":"metric","tags":["metric:loss","phase:train"]}]}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", "Bearer job-token")
	response, err := http.DefaultClient.Do(request)
	must(err)
	response.Body.Close()
	if response.StatusCode != http.StatusAccepted {
		t.Fatalf("manifest status %d", response.StatusCode)
	}
	token := func(user domain.User, scopes ...string) string {
		secret := "jdp_" + ids.New()
		must(repository.CreatePersonalAccessToken(ctx, store.PersonalAccessToken{ID: ids.New(), UserID: user.ID, Name: "cli", Prefix: secret[:12], Scopes: scopes, CreatedAt: now}, auth.TokenHash(secret)))
		path := filepath.Join(root, secret)
		must(os.WriteFile(path, []byte(secret), 0o600))
		return path
	}
	return &dashboardFixture{t: t, url: server.URL, job: training.ID, emptyJob: empty.ID, writer: token(owner, "jobs:read", "jobs:write"), reader: token(owner, "jobs:read"), out: token(stranger, "jobs:read", "jobs:write")}
}

func (f *dashboardFixture) run(token, stdin string, args ...string) (int, string, string) {
	f.t.Helper()
	var out, stderr bytes.Buffer
	app := cli.New(&out, &stderr)
	app.In = strings.NewReader(stdin)
	code := app.Run(context.Background(), append([]string{"--server", f.url, "--token-file", token, "--format", "json", "dashboards"}, args...))
	return code, out.String(), stderr.String()
}

type created struct {
	ID          string   `json:"id"`
	Created     bool     `json:"created"`
	Active      bool     `json:"active"`
	WidgetCount int      `json:"widget_count"`
	TemplateID  string   `json:"template_id"`
	AttemptID   string   `json:"attempt_id"`
	Warnings    []string `json:"warnings"`
}

func (f *dashboardFixture) create(stdin string, args ...string) created {
	f.t.Helper()
	code, out, stderr := f.run(f.writer, stdin, append([]string{"create"}, args...)...)
	if code != cli.ExitOK {
		f.t.Fatalf("exit=%d stderr=%s", code, stderr)
	}
	var result created
	if err := json.Unmarshal([]byte(out), &result); err != nil {
		f.t.Fatalf("output %q: %v", out, err)
	}
	return result
}

func (f *dashboardFixture) names() []string {
	f.t.Helper()
	code, out, stderr := f.run(f.reader, "", "list", f.job)
	if code != cli.ExitOK {
		f.t.Fatalf("list exit=%d stderr=%s", code, stderr)
	}
	var list struct {
		Items []struct{ Name string }
	}
	_ = json.Unmarshal([]byte(out), &list)
	names := []string{}
	for _, item := range list.Items {
		names = append(names, item.Name)
	}
	return names
}

func TestCreateDashboardIsRetrySafe(t *testing.T) {
	f := newDashboardFixture(t)
	first := f.create("", "--name", " Nightly ", f.job)
	if !first.Created || !first.Active || first.ID == "" || first.Warnings == nil {
		t.Fatalf("created: %#v", first)
	}
	code, _, stderr := f.run(f.writer, "", "create", "--name", "Nightly", f.job)
	if code != cli.ExitConflict || !strings.Contains(stderr, `"dashboard_exists"`) || !strings.Contains(stderr, first.ID) {
		t.Fatalf("duplicate: exit=%d stderr=%s", code, stderr)
	}
	// An idempotent retry succeeds even when its template would no longer resolve.
	retry := f.create("", "--name", "Nightly", "--if-not-exists", "--template", "roc-does-not-exist", f.job)
	if retry.Created || retry.ID != first.ID {
		t.Fatalf("retry: %#v", retry)
	}
	if names := f.names(); len(names) != 2 { // the implicit default plus one
		t.Fatalf("dashboards: %v", names)
	}
}

func TestCreateDashboardFromTemplate(t *testing.T) {
	f := newDashboardFixture(t)
	result := f.create("", "--name", "Training", "--template", "training-general", "--no-activate", f.job)
	if result.TemplateID != "training-general" || result.WidgetCount == 0 || result.AttemptID == "" || result.Active || len(result.Warnings) != 1 {
		t.Fatalf("template dashboard: %#v", result)
	}
	code, out, stderr := f.run(f.reader, "", "get", f.job, result.ID)
	if code != cli.ExitOK || !strings.Contains(out, `"train_loss"`) || !strings.Contains(out, `"template_id":"training-general"`) {
		t.Fatalf("get exit=%d out=%s stderr=%s", code, out, stderr)
	}
	// The saved configuration can be versioned and used to create another dashboard.
	copied := f.create(out, "--name", "Copy", "--config", "-", f.emptyJob)
	if copied.WidgetCount != result.WidgetCount || copied.TemplateID != "training-general" {
		t.Fatalf("copied: %#v", copied)
	}
	code, out, _ = f.run(f.reader, "", "templates", f.job)
	if code != cli.ExitOK || !strings.Contains(out, `"compatibility":"incompatible"`) || !strings.Contains(out, `"compatibility":"partially_compatible"`) {
		t.Fatalf("templates exit=%d out=%.300s", code, out)
	}
}

func TestCreateDashboardErrorsAreActionable(t *testing.T) {
	f := newDashboardFixture(t)
	for name, test := range map[string]struct {
		token, stdin string
		args         []string
		code         int
		message      string
	}{
		"missing name":          {f.writer, "", []string{"create", f.job}, cli.ExitUsage, "--name"},
		"missing job":           {f.writer, "", []string{"create", "--name", "X"}, cli.ExitUsage, "job ID"},
		"options after job":     {f.writer, "", []string{"create", "--name", "X", f.job, "--no-activate"}, cli.ExitUsage, "after the options"},
		"unknown option":        {f.writer, "", []string{"create", "--nope", f.job}, cli.ExitUsage, "nope"},
		"exclusive options":     {f.writer, "", []string{"create", "--name", "X", "--template", "a", "--config", "-", f.job}, cli.ExitUsage, "not both"},
		"attempt alone":         {f.writer, "", []string{"create", "--name", "X", "--attempt", "a", f.job}, cli.ExitUsage, "--template"},
		"unknown template":      {f.writer, "", []string{"create", "--name", "X", "--template", "nope", f.job}, cli.ExitUsage, "training-general"},
		"incompatible template": {f.writer, "", []string{"create", "--name", "X", "--template", "generic-heatmap", f.job}, cli.ExitConflict, "missing"},
		"unknown attempt":       {f.writer, "", []string{"create", "--name", "X", "--template", "training-general", "--attempt", "nope", f.job}, cli.ExitNotFound, "attempt"},
		"broken JSON":           {f.writer, "{", []string{"create", "--name", "X", "--config", "-", f.job}, cli.ExitUsage, "valid JSON"},
		"no widgets":            {f.writer, `{"schema_version":1}`, []string{"create", "--name", "X", "--config", "-", f.job}, cli.ExitUsage, "widgets"},
		"missing file":          {f.writer, "", []string{"create", "--name", "X", "--config", "does-not-exist.json", f.job}, cli.ExitUsage, "--config"},
		"invalid widget":        {f.writer, `{"schema_version":1,"widgets":[{"id":"a","type":"nope","size":{"columns":1,"rows":1},"position":{"x":0,"y":0},"sources":[]}]}`, []string{"create", "--name", "X", "--config", "-", f.job}, cli.ExitError, "Widget type"},
		"read-only token":       {f.reader, "", []string{"create", "--name", "X", f.job}, cli.ExitAuth, "insufficient_scope"},
		"other user's job":      {f.out, "", []string{"create", "--name", "X", f.job}, cli.ExitAuth, "code"},
		"unknown job":           {f.writer, "", []string{"create", "--name", "X", "nope"}, cli.ExitNotFound, "code"},
	} {
		t.Run(name, func(t *testing.T) {
			f.t = t
			code, out, stderr := f.run(test.token, test.stdin, test.args...)
			if code != test.code || out != "" || !strings.Contains(stderr, test.message) {
				t.Fatalf("exit=%d want=%d out=%q stderr=%s", code, test.code, out, stderr)
			}
		})
	}
	f.t = t
	// No failure may leave a partial dashboard behind.
	if names := f.names(); len(names) != 1 {
		t.Fatalf("dashboards after failures: %v", names)
	}
}
