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

func (a *Agent) loadManagedArtifact(ctx context.Context, record *runtimeAssignment) (string, string, error) {
	artifact := record.ManagedArtifact
	if artifact == nil {
		return "", "", errors.New("managed artifact metadata is absent from the assignment")
	}
	defer a.lockManagedImage(artifact.RuntimeImage)()
	if err := ctx.Err(); err != nil {
		return "", "", err // Cancelled while another job was loading this image.
	}
	started := time.Now()
	if a.reuseManagedImage(ctx, *artifact) {
		a.log.Info("managed_image_reused", "job_id", record.JobID, "image", artifact.RuntimeImage)
		return artifact.RuntimeImage, artifact.Digest, nil
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, a.config.ServerURL+"/api/v1/agent/assignments/"+record.ID+"/artifact", nil)
	if err != nil {
		return "", "", err
	}
	request.Header.Set("Authorization", "Bearer "+a.credential)
	request.Header.Set("X-JobDock-Protocol-Version", "1")
	artifactClient := *a.http
	artifactClient.Timeout = 0

	response, err := artifactClient.Do(request)
	if err != nil {
		return "", "", err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return "", "", readAPIError(response)
	}
	if response.Header.Get("X-JobDock-Content-SHA256") != artifact.SHA256 || response.Header.Get("X-JobDock-OCI-Digest") != artifact.Digest {
		return "", "", errors.New("managed artifact response does not match the assignment")
	}
	// Stream straight into Docker instead of spooling the archive to disk first.
	// The archive is untrusted until its digest matches, so nothing runs before
	// the check below and a mismatching image is removed again.
	hash := sha256.New()
	counter := &countingWriter{}
	body := io.TeeReader(io.LimitReader(response.Body, artifact.Size+1), io.MultiWriter(hash, counter))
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
		cleanupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
		defer cancel()
		if err := a.docker.RemoveImage(cleanupCtx, artifact.RuntimeImage); err != nil {
			a.log.Warn("unverified_image_cleanup_failed", "image", artifact.RuntimeImage, "error", err)
		}
		return "", "", loadErr
	}
	imageID := a.docker.ImageID(ctx, artifact.RuntimeImage)
	if imageID == "" {
		return "", "", errors.New("Docker did not load the managed artifact runtime image")
	}
	a.rememberManagedImage(*artifact, imageID)
	a.log.Info("managed_image_loaded", "job_id", record.JobID, "image", artifact.RuntimeImage, "bytes", artifact.Size, "duration", time.Since(started).Round(time.Millisecond))
	return artifact.RuntimeImage, artifact.Digest, nil
}

type countingWriter struct{ written int64 }

func (w *countingWriter) Write(data []byte) (int, error) {
	w.written += int64(len(data))
	return len(data), nil
}
