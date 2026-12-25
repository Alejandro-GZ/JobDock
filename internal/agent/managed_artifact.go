package agent

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"
)

// loadManagedArtifact starts over after a network failure. Errors of Docker or
// of the archive itself are final.
func (a *Agent) loadManagedArtifact(ctx context.Context, record *runtimeAssignment) (image, digest string, pull map[string]any, err error) {
	err = a.retry(ctx, "image", record.JobID, func(ctx context.Context) error {
		var loadErr error
		image, digest, pull, loadErr = a.loadManagedArtifactOnce(ctx, record)
		return loadErr
	})
	return image, digest, pull, err
}

func (a *Agent) loadManagedArtifactOnce(ctx context.Context, record *runtimeAssignment) (string, string, map[string]any, error) {
	artifact := record.ManagedArtifact
	if artifact == nil {
		return "", "", nil, permanentError{errors.New("managed artifact metadata is absent from the assignment")}
	}
	defer a.lockManagedImage(artifact.RuntimeImage)()
	if err := ctx.Err(); err != nil {
		return "", "", nil, err // Cancelled while another job was loading this image.
	}
	started := time.Now()
	if a.reuseManagedImage(ctx, *artifact) {
		a.log.Info("managed_image_reused", "job_id", record.JobID, "image", artifact.RuntimeImage)
		return artifact.RuntimeImage, artifact.Digest, managedPull("hit", 0, 0, time.Since(started)), nil
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	guard := newStallGuard(cancel)
	defer guard.timer.Stop()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, a.config.ServerURL+"/api/v1/agent/assignments/"+record.ID+"/artifact", nil)
	if err != nil {
		return "", "", nil, err
	}
	request.Header.Set("Authorization", "Bearer "+a.token())
	request.Header.Set("X-JobDock-Protocol-Version", "1")
	requested := time.Now()
	response, err := a.transferClient().Do(request)
	if err != nil {
		return "", "", nil, err
	}
	defer response.Body.Close()
	guard.source = response.Body
	if response.StatusCode != http.StatusOK {
		return "", "", nil, readAPIError(response)
	}
	if response.Header.Get("X-JobDock-Content-SHA256") != artifact.SHA256 || response.Header.Get("X-JobDock-OCI-Digest") != artifact.Digest {
		return "", "", nil, permanentError{errors.New("managed artifact response does not match the assignment")}
	}
	// Stream straight into Docker instead of spooling the archive to disk first.
	// The archive is untrusted until its digest matches, so nothing runs before
	// the check below and a mismatching image is removed again.
	hash := sha256.New()
	counter := &countingWriter{}
	network := &timedReader{source: guard, waited: time.Since(requested)}
	body := io.TeeReader(io.LimitReader(network, artifact.Size+1), io.MultiWriter(hash, counter))
	loadErr := a.docker.Load(ctx, body)
	if loadErr == nil {
		// Docker may stop at the tar trailer; the digest covers every byte.
		_, loadErr = io.Copy(io.Discard, body)
	}
	if loadErr == nil && counter.written != artifact.Size {
		loadErr = fmt.Errorf("managed artifact size mismatch: expected %d, received %d", artifact.Size, counter.written)
	}
	if loadErr == nil && hex.EncodeToString(hash.Sum(nil)) != artifact.SHA256 {
		loadErr = errors.New("managed artifact SHA-256 mismatch")
	}
	if loadErr != nil {
		if guard.failure == nil {
			loadErr = permanentError{loadErr}
		}
		cleanupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
		defer cancel()
		if err := a.docker.RemoveImage(cleanupCtx, artifact.RuntimeImage); err != nil {
			a.log.Warn("unverified_image_cleanup_failed", "image", artifact.RuntimeImage, "error", err)
		}
		return "", "", nil, loadErr
	}
	imageID := a.docker.ImageID(ctx, artifact.RuntimeImage)
	if imageID == "" {
		return "", "", nil, permanentError{errors.New("Docker did not load the managed artifact runtime image")}
	}
	a.rememberManagedImage(*artifact, imageID)
	elapsed := time.Since(started)
	a.log.Info("managed_image_loaded", "job_id", record.JobID, "image", artifact.RuntimeImage, "bytes", artifact.Size, "network_ms", network.waited.Milliseconds(), "duration", elapsed.Round(time.Millisecond))
	return artifact.RuntimeImage, artifact.Digest, managedPull("miss", artifact.Size, network.waited, elapsed), nil
}

// managedPull mirrors the timing of registry pulls for images served by JobDock.
// Transfer and loading overlap, so the network share is the time spent waiting
// for bytes and the rest belongs to hashing and Docker's load.
func managedPull(cache string, bytes int64, network, total time.Duration) map[string]any {
	return map[string]any{"source": "managed", "timing": map[string]any{
		"cache": cache, "downloaded_bytes": bytes, "network_ms": network.Milliseconds(),
		"load_ms": max(0, (total - network).Milliseconds()), "total_ms": total.Milliseconds(),
	}}
}

type timedReader struct {
	source io.Reader
	waited time.Duration
}

func (r *timedReader) Read(data []byte) (int, error) {
	started := time.Now()
	count, err := r.source.Read(data)
	r.waited += time.Since(started)
	return count, err
}

type countingWriter struct{ written int64 }

func (w *countingWriter) Write(data []byte) (int, error) {
	w.written += int64(len(data))
	return len(data), nil
}
