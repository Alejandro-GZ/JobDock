package agent

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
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

// fakeDocker implements the image endpoints used by the managed image cache.
type fakeDocker struct {
	mu      sync.Mutex
	images  map[string]string
	loads   int
	inUse   map[string]bool
	readAll bool
}

func (d *fakeDocker) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	d.mu.Lock()
	defer d.mu.Unlock()
	switch {
	case r.Method == http.MethodPost && r.URL.Path == "/images/load":
		if d.readAll {
			_, _ = io.Copy(io.Discard, r.Body)
		}
		d.loads++
		d.images["jobdock.local/managed/build:artifact"] = "sha256:loaded"
		_, _ = io.WriteString(w, `{"stream":"Loaded"}`)
	case r.Method == http.MethodGet && r.URL.Path == "/images/json":
		tags := []map[string]any{}
		for tag := range d.images {
			tags = append(tags, map[string]any{"RepoTags": []string{tag}})
		}
		_ = json.NewEncoder(w).Encode(tags)
	case r.Method == http.MethodGet && strings.HasSuffix(r.URL.Path, "/json"):
		id, ok := d.images[strings.TrimSuffix(strings.TrimPrefix(r.URL.Path, "/images/"), "/json")]
		if !ok {
			http.NotFound(w, r)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]string{"Id": id})
	case r.Method == http.MethodDelete:
		image := strings.TrimPrefix(r.URL.Path, "/images/")
		if d.inUse[image] {
			w.WriteHeader(http.StatusConflict)
			_, _ = io.WriteString(w, `{"message":"image is being used"}`)
			return
		}
		delete(d.images, image)
		_, _ = io.WriteString(w, `[]`)
	default:
		http.NotFound(w, r)
	}
}

func imageCacheAgent(t *testing.T, docker *fakeDocker, body []byte, artifact domain.ManagedArtifact) (*Agent, *int) {
	t.Helper()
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
	engine := &http.Server{Handler: docker}
	go func() { _ = engine.Serve(listener) }()
	t.Cleanup(func() { _ = engine.Close() })
	downloads, mu := 0, sync.Mutex{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		downloads++
		mu.Unlock()
		w.Header().Set("X-JobDock-Content-SHA256", artifact.SHA256)
		w.Header().Set("X-JobDock-OCI-Digest", artifact.Digest)
		w.Header().Set("Content-Length", strconv.Itoa(len(body)))
		_, _ = w.Write(body)
	}))
	t.Cleanup(server.Close)
	return New(config.Agent{ServerURL: server.URL, StateDir: t.TempDir(), DockerSocket: socket, ImageRetention: time.Hour}, slog.New(slog.NewTextHandler(io.Discard, nil))), &downloads
}

func testArtifact(body []byte) domain.ManagedArtifact {
	sum := sha256.Sum256(body)
	return domain.ManagedArtifact{BuildID: "build", Digest: "sha256:" + strings.Repeat("a", 64), SHA256: hex.EncodeToString(sum[:]), Size: int64(len(body)), RuntimeImage: "jobdock.local/managed/build:artifact"}
}

func managedRecord(artifact domain.ManagedArtifact) *runtimeAssignment {
	return &runtimeAssignment{Assignment: domain.Assignment{ID: "assignment", JobID: "job", ManagedArtifact: &artifact}}
}

func TestManagedImageIsTransferredOnceForConcurrentAndLaterJobs(t *testing.T) {
	body := []byte("verified image archive")
	artifact := testArtifact(body)
	docker := &fakeDocker{images: map[string]string{}, readAll: true}
	agent, downloads := imageCacheAgent(t, docker, body, artifact)
	var group sync.WaitGroup
	for range 4 {
		group.Add(1)
		go func() {
			defer group.Done()
			if image, digest, _, err := agent.loadManagedArtifact(context.Background(), managedRecord(artifact)); err != nil || image != artifact.RuntimeImage || digest != artifact.Digest {
				t.Errorf("image=%q digest=%q error=%v", image, digest, err)
			}
		}()
	}
	group.Wait()
	if *downloads != 1 || docker.loads != 1 {
		t.Fatalf("downloads=%d loads=%d", *downloads, docker.loads)
	}
	// A tag that no longer names the verified content must be loaded again.
	docker.images[artifact.RuntimeImage] = "sha256:replaced"
	if _, _, _, err := agent.loadManagedArtifact(context.Background(), managedRecord(artifact)); err != nil {
		t.Fatal(err)
	}
	if *downloads != 2 || len(agent.imageLocks) != 0 {
		t.Fatalf("downloads=%d locks=%d", *downloads, len(agent.imageLocks))
	}
}

func TestManagedImageReusesContentAddressedDockerImageWithoutState(t *testing.T) {
	body := []byte("archive")
	artifact := testArtifact(body)
	docker := &fakeDocker{images: map[string]string{artifact.RuntimeImage: artifact.Digest}}
	agent, downloads := imageCacheAgent(t, docker, body, artifact)
	if _, _, _, err := agent.loadManagedArtifact(context.Background(), managedRecord(artifact)); err != nil || *downloads != 0 {
		t.Fatalf("downloads=%d error=%v", *downloads, err)
	}
}

func TestManagedImageRemovesArchiveThatFailsVerification(t *testing.T) {
	for name, mutate := range map[string]func(*domain.ManagedArtifact){
		"digest": func(a *domain.ManagedArtifact) { a.SHA256 = strings.Repeat("0", 64) },
		"size":   func(a *domain.ManagedArtifact) { a.Size++ },
	} {
		// Docker that ignores trailing bytes must not hide a mismatch either.
		for _, readAll := range []bool{true, false} {
			t.Run(name, func(t *testing.T) {
				body := []byte("tampered archive")
				artifact := testArtifact(body)
				mutate(&artifact)
				docker := &fakeDocker{images: map[string]string{}, readAll: readAll}
				agent, _ := imageCacheAgent(t, docker, body, artifact)
				if _, _, _, err := agent.loadManagedArtifact(context.Background(), managedRecord(artifact)); err == nil {
					t.Fatal("unverified archive was accepted")
				}
				if len(docker.images) != 0 || len(agent.readImageCache().Images) != 0 {
					t.Fatalf("unverified image was kept: %v", docker.images)
				}
			})
		}
	}
}

func TestSweepEvictsOnlyExpiredUnusedManagedImages(t *testing.T) {
	expired, busy, recent := managedImagePrefix+"expired:artifact", managedImagePrefix+"busy:artifact", managedImagePrefix+"recent:artifact"
	unknown, foreign := managedImagePrefix+"unknown:artifact", "python:3.13"
	docker := &fakeDocker{images: map[string]string{expired: "1", busy: "2", recent: "3", unknown: "4", foreign: "5"}, inUse: map[string]bool{busy: true}}
	agent, _ := imageCacheAgent(t, docker, nil, domain.ManagedArtifact{})
	now := time.Now().UTC()
	old := now.Add(-2 * time.Hour)
	agent.writeImageCache(imageCacheState{Version: imageCacheStateVersion, Images: map[string]cachedImage{expired: {LastUsed: old}, busy: {LastUsed: old}, recent: {LastUsed: now}, managedImagePrefix + "gone:artifact": {LastUsed: old}}})
	agent.sweepManagedImages(context.Background(), now)
	if _, found := docker.images[expired]; found || len(docker.images) != 4 {
		t.Fatalf("remaining images: %v", docker.images)
	}
	state := agent.readImageCache()
	if len(state.Images) != 3 || !state.Images[unknown].LastUsed.Equal(now) {
		t.Fatalf("cache state: %+v", state.Images)
	}
}
