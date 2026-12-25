package store

import (
	"context"
	"testing"
	"time"

	"github.com/jobdock/jobdock/internal/domain"
	"github.com/jobdock/jobdock/internal/ids"
)

func messagingStore(t *testing.T) (*Store, domain.Node, domain.Job, string) {
	t.Helper()
	ctx, now := context.Background(), time.Now().UTC()
	repository, err := Open(t.TempDir() + "/jobdock.db")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = repository.Close() })
	user := domain.User{ID: ids.New(), Username: "owner", Role: domain.RoleMember, CreatedAt: now}
	if err = repository.CreateUser(ctx, user, "hash"); err != nil {
		t.Fatal(err)
	}
	node := domain.Node{ID: ids.New(), Name: "node", Status: domain.NodeOnline, ProtocolVersion: 1, CPUTotalMillis: 4000, MemoryTotalBytes: 8 << 30, Labels: map[string]string{}, LastHeartbeat: now, CreatedAt: now}
	if err = repository.UpsertNode(ctx, node, "credential"); err != nil {
		t.Fatal(err)
	}
	job := domain.Job{ID: ids.New(), OwnerID: user.ID, Spec: domain.JobSpec{Name: "job", Image: "alpine", Command: []string{"true"}, Resources: domain.Resources{CPUMillis: 100, MemoryBytes: 1024}}, Status: domain.JobQueued, DesiredStatus: domain.JobRunning, ObservedStatus: domain.JobQueued, CreatedAt: now}
	queue := repository.Changed(SchedulerTopic)
	if err = repository.CreateJob(ctx, job); err != nil {
		t.Fatal(err)
	}
	expectChange(t, "queue", queue)
	attemptID := ids.New()
	order := repository.Changed(NodeTopic(node.ID))
	if err = repository.ReserveJob(ctx, job.ID, node.ID, attemptID, ids.New(), "token", []byte("token"), nil); err != nil {
		t.Fatal(err)
	}
	expectChange(t, "node", order)
	return repository, node, job, attemptID
}

func expectChange(t *testing.T, topic string, changed <-chan struct{}) {
	t.Helper()
	select {
	case <-changed:
	case <-time.After(time.Second):
		t.Fatalf("nobody was told about the change of the %s", topic)
	}
}

func TestStopWakesTheNodeAndTheEndWakesTheQueue(t *testing.T) {
	ctx := context.Background()
	repository, node, job, _ := messagingStore(t)
	for _, status := range []domain.JobStatus{domain.JobPullingImage, domain.JobStarting, domain.JobRunning} {
		if err := repository.UpdateJobStatus(ctx, job.ID, status, nil, "", ""); err != nil {
			t.Fatal(err)
		}
	}
	order := repository.Changed(NodeTopic(node.ID))
	if err := repository.RequestStop(ctx, job.ID); err != nil {
		t.Fatal(err)
	}
	expectChange(t, "node", order)
	queue := repository.Changed(SchedulerTopic)
	// The job ended by itself before the stop reached it.
	at, exitCode := time.Now().UTC().Add(-time.Hour).Truncate(time.Millisecond), 0
	if err := repository.UpdateJobStatusAt(ctx, job.ID, domain.JobSucceeded, &exitCode, "", "", at); err != nil {
		t.Fatal(err)
	}
	expectChange(t, "queue", queue)
	stored, err := repository.Job(ctx, job.ID)
	if err != nil || stored.FinishedAt == nil || !stored.FinishedAt.Equal(at) {
		t.Fatalf("finished at %v, want %v (%v)", stored.FinishedAt, at, err)
	}
}

func TestAgentEventsAreKeptWhenTheServerUsedTheirNumber(t *testing.T) {
	ctx := context.Background()
	repository, _, job, attemptID := messagingStore(t)
	existing, _ := repository.Events(ctx, job.ID, 0)
	next := existing[len(existing)-1].Sequence + 1
	if err := repository.AppendServerEvent(ctx, job.ID, "checkpoint_requested", map[string]any{}); err != nil {
		t.Fatal(err)
	}
	event := domain.Event{JobID: job.ID, AttemptID: attemptID, Sequence: next, Type: "container_started", CreatedAt: time.Now().UTC()}
	for range 3 { // The agent repeats an event whose reply was lost.
		if err := repository.AppendEvent(ctx, event); err != nil {
			t.Fatal(err)
		}
	}
	events, err := repository.Events(ctx, job.ID, 0)
	if err != nil || len(events) != len(existing)+2 || events[len(events)-1].Type != "container_started" || events[len(events)-1].Sequence != next+1 {
		t.Fatalf("events=%#v error=%v", events, err)
	}
}

func TestPreparingAssignmentsDoNotHoldBackTheNextOne(t *testing.T) {
	ctx := context.Background()
	repository, node, job, _ := messagingStore(t)
	first, err := repository.AssignmentForNode(ctx, node.ID)
	if err != nil || first.JobID != job.ID {
		t.Fatalf("assignment=%#v error=%v", first, err)
	}
	if _, err = repository.AssignmentForNode(ctx, node.ID, first.ID); err != ErrNotFound {
		t.Fatalf("the assignment in preparation was offered again: %v", err)
	}
	second := job
	second.ID = ids.New()
	if err = repository.CreateJob(ctx, second); err != nil {
		t.Fatal(err)
	}
	if err = repository.ReserveJob(ctx, second.ID, node.ID, ids.New(), ids.New(), "token-two", []byte("token"), nil); err != nil {
		t.Fatal(err)
	}
	if next, err := repository.AssignmentForNode(ctx, node.ID, first.ID); err != nil || next.JobID != second.ID {
		t.Fatalf("assignment=%#v error=%v", next, err)
	}
}
