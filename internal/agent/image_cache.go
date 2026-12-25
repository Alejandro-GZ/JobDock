package agent

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/jobdock/jobdock/internal/domain"
)

const (
	managedImagePrefix     = "jobdock.local/managed/"
	imageCacheSweepPeriod  = time.Hour
	imageCacheStateVersion = 1
)

// cachedImage binds a Docker image to the verified artifact it was loaded from.
// The Docker image ID is content-addressed, so a matching ID proves that the
// local tag still names the bytes whose SHA-256 was checked at load time.
type cachedImage struct {
	Digest   string    `json:"digest"`
	SHA256   string    `json:"sha256"`
	ImageID  string    `json:"image_id"`
	LastUsed time.Time `json:"last_used"`
}

type imageCacheState struct {
	Version int                    `json:"version"`
	Images  map[string]cachedImage `json:"images"`
}

func (a *Agent) imageCachePath() string {
	return filepath.Join(a.config.StateDir, "image-cache.json")
}

// readImageCache must be called with imageCacheMu held. A missing or damaged
// file only costs a reload, so it never fails the job.
func (a *Agent) readImageCache() imageCacheState {
	state := imageCacheState{}
	data, err := os.ReadFile(a.imageCachePath())
	if err != nil || json.Unmarshal(data, &state) != nil || state.Version != imageCacheStateVersion || state.Images == nil {
		return imageCacheState{Version: imageCacheStateVersion, Images: map[string]cachedImage{}}
	}
	return state
}

func (a *Agent) writeImageCache(state imageCacheState) {
	data, err := json.MarshalIndent(state, "", "  ")
	if err == nil {
		temporary := a.imageCachePath() + ".tmp"
		if err = os.WriteFile(temporary, data, 0o600); err == nil {
			err = os.Rename(temporary, a.imageCachePath())
		}
	}
	if err != nil {
		a.log.Warn("image_cache_persist_failed", "error", err)
	}
}

// lockManagedImage serializes load, reuse and eviction of one runtime image so
// concurrent jobs of the same build share a single transfer.
func (a *Agent) lockManagedImage(image string) func() {
	a.imageCacheMu.Lock()
	if a.imageLocks == nil {
		a.imageLocks = map[string]*imageLock{}
	}
	lock := a.imageLocks[image]
	if lock == nil {
		lock = &imageLock{}
		a.imageLocks[image] = lock
	}
	lock.users++
	a.imageCacheMu.Unlock()
	lock.mu.Lock()
	return func() {
		lock.mu.Unlock()
		a.imageCacheMu.Lock()
		defer a.imageCacheMu.Unlock()
		if lock.users--; lock.users == 0 {
			delete(a.imageLocks, image)
		}
	}
}

// reuseManagedImage reports whether Docker already holds the verified artifact.
func (a *Agent) reuseManagedImage(ctx context.Context, artifact domain.ManagedArtifact) bool {
	imageID := a.docker.ImageID(ctx, artifact.RuntimeImage)
	if imageID == "" {
		return false
	}
	a.imageCacheMu.Lock()
	defer a.imageCacheMu.Unlock()
	state := a.readImageCache()
	entry, known := state.Images[artifact.RuntimeImage]
	recorded := known && entry.ImageID == imageID && entry.Digest == artifact.Digest && entry.SHA256 == artifact.SHA256
	// Docker's containerd image store identifies images by manifest digest, which
	// is exactly the immutable digest assigned to the job.
	if !recorded && imageID != artifact.Digest {
		return false
	}
	state.Images[artifact.RuntimeImage] = cachedImage{Digest: artifact.Digest, SHA256: artifact.SHA256, ImageID: imageID, LastUsed: time.Now().UTC()}
	a.writeImageCache(state)
	return true
}

func (a *Agent) rememberManagedImage(artifact domain.ManagedArtifact, imageID string) {
	a.imageCacheMu.Lock()
	defer a.imageCacheMu.Unlock()
	state := a.readImageCache()
	state.Images[artifact.RuntimeImage] = cachedImage{Digest: artifact.Digest, SHA256: artifact.SHA256, ImageID: imageID, LastUsed: time.Now().UTC()}
	a.writeImageCache(state)
}

func (a *Agent) imageCacheLoop(ctx context.Context) {
	if a.config.ImageRetention <= 0 {
		return
	}
	ticker := time.NewTicker(imageCacheSweepPeriod)
	defer ticker.Stop()
	for {
		a.sweepManagedImages(ctx, time.Now().UTC())
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// sweepManagedImages removes managed images that no job used within the
// retention window. Docker refuses to remove images with containers, and the
// server keeps the artifact, so an evicted image is simply loaded again.
func (a *Agent) sweepManagedImages(ctx context.Context, now time.Time) {
	images, err := a.docker.ImageTags(ctx, managedImagePrefix+"*")
	if err != nil {
		if ctx.Err() == nil {
			a.log.Warn("image_cache_list_failed", "error", err)
		}
		return
	}
	present := map[string]bool{}
	var expired []string
	a.imageCacheMu.Lock()
	state := a.readImageCache()
	for _, image := range images {
		if !strings.HasPrefix(image, managedImagePrefix) {
			continue
		}
		present[image] = true
		entry, known := state.Images[image]
		if !known {
			// Images loaded by an older agent get a full window from first sight.
			state.Images[image] = cachedImage{LastUsed: now}
		} else if now.Sub(entry.LastUsed) > a.config.ImageRetention {
			expired = append(expired, image)
		}
	}
	for image := range state.Images {
		if !present[image] && a.imageLocks[image] == nil {
			delete(state.Images, image)
		}
	}
	a.writeImageCache(state)
	a.imageCacheMu.Unlock()
	for _, image := range expired {
		a.evictManagedImage(ctx, image, now)
	}
}

func (a *Agent) evictManagedImage(ctx context.Context, image string, now time.Time) {
	defer a.lockManagedImage(image)()
	a.imageCacheMu.Lock()
	entry, known := a.readImageCache().Images[image]
	a.imageCacheMu.Unlock()
	if !known || now.Sub(entry.LastUsed) <= a.config.ImageRetention {
		return // A job used it after the sweep selected it.
	}
	if err := a.docker.RemoveImage(ctx, image); err != nil {
		a.log.Warn("image_cache_evict_failed", "image", image, "error", err)
		return
	}
	a.imageCacheMu.Lock()
	state := a.readImageCache()
	delete(state.Images, image)
	a.writeImageCache(state)
	a.imageCacheMu.Unlock()
	a.log.Info("image_cache_evicted", "image", image, "last_used", entry.LastUsed)
}
