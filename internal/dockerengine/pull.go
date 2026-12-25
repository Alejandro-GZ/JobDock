package dockerengine

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// PullStats splits an image pull into the phases reported by Docker. Layers
// download in parallel while others are extracted, so DownloadMS and ExtractMS
// are each the time during which at least one layer was in that phase; they
// overlap and do not add up to TotalMS.
type PullStats struct {
	// Cache is "hit" when nothing was fetched, "partial" when some layers were
	// already present and "miss" otherwise.
	Cache           string `json:"cache"`
	Layers          int    `json:"layers"`
	CachedLayers    int    `json:"cached_layers"`
	DownloadedBytes int64  `json:"downloaded_bytes"`
	// ResolveMS covers authentication and the manifest, until Docker names the image.
	ResolveMS  int64 `json:"resolve_ms"`
	DownloadMS int64 `json:"download_ms"`
	ExtractMS  int64 `json:"extract_ms"`
	// UnpackTailMS is the time left after the last byte arrived.
	UnpackTailMS int64 `json:"unpack_tail_ms"`
	TotalMS      int64 `json:"total_ms"`
}

type pullMessage struct {
	Status   string `json:"status"`
	ID       string `json:"id"`
	Error    string `json:"error"`
	Progress struct {
		Total int64 `json:"total"`
	} `json:"progressDetail"`
}

func (c *Client) Pull(ctx context.Context, image string, registryAuth string) (PullStats, error) {
	headers := http.Header{}
	if registryAuth != "" {
		headers.Set("X-Registry-Auth", registryAuth)
	}
	recorder := newPullRecorder(time.Now())
	response, err := c.request(ctx, "POST", "/images/create?fromImage="+url.QueryEscape(image), nil, headers)
	if err != nil {
		return PullStats{}, err
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return PullStats{}, apiError(response)
	}
	scanner := bufio.NewScanner(response.Body)
	scanner.Buffer(make([]byte, 64*1024), 2<<20)
	for scanner.Scan() {
		var message pullMessage
		if json.Unmarshal(scanner.Bytes(), &message) != nil {
			continue
		}
		if message.Error != "" {
			return PullStats{}, errors.New(message.Error)
		}
		recorder.observe(message, time.Now())
	}
	if err := scanner.Err(); err != nil {
		return PullStats{}, err
	}
	return recorder.finish(time.Now()), nil
}

type phaseClock struct {
	active  map[string]bool
	since   time.Time
	elapsed time.Duration
}

func (p *phaseClock) set(id string, active bool, now time.Time) {
	if p.active[id] == active {
		return
	}
	if active {
		if len(p.active) == 0 {
			p.since = now
		}
		p.active[id] = true
		return
	}
	delete(p.active, id)
	if len(p.active) == 0 {
		p.elapsed += now.Sub(p.since)
	}
}

func (p *phaseClock) stop(now time.Time) time.Duration {
	if len(p.active) > 0 {
		p.elapsed += now.Sub(p.since)
		p.active = map[string]bool{}
	}
	return p.elapsed
}

type pullRecorder struct {
	started, resolved, lastByte time.Time
	layers                      map[string]int64 // compressed size, 0 when Docker did not report it
	cached                      map[string]bool
	download, extract           phaseClock
}

func newPullRecorder(now time.Time) *pullRecorder {
	return &pullRecorder{started: now, layers: map[string]int64{}, cached: map[string]bool{}, download: phaseClock{active: map[string]bool{}}, extract: phaseClock{active: map[string]bool{}}}
}

func (r *pullRecorder) observe(message pullMessage, now time.Time) {
	if r.resolved.IsZero() {
		r.resolved = now
	}
	id := message.ID
	switch message.Status {
	case "Pulling fs layer", "Waiting":
		r.layers[id] += 0
	case "Already exists":
		r.layers[id] += 0
		r.cached[id] = true
	case "Downloading":
		r.layers[id] = max(r.layers[id], message.Progress.Total)
		r.download.set(id, true, now)
	case "Verifying Checksum":
	case "Download complete":
		r.layers[id] += 0
		r.download.set(id, false, now)
		r.lastByte = now
	case "Extracting":
		r.download.set(id, false, now)
		r.extract.set(id, true, now)
	case "Pull complete":
		r.layers[id] += 0
		r.download.set(id, false, now)
		r.extract.set(id, false, now)
	}
}

func (r *pullRecorder) finish(now time.Time) PullStats {
	if r.resolved.IsZero() {
		r.resolved = now
	}
	stats := PullStats{Layers: len(r.layers), CachedLayers: len(r.cached), ResolveMS: r.resolved.Sub(r.started).Milliseconds(), DownloadMS: r.download.stop(now).Milliseconds(), ExtractMS: r.extract.stop(now).Milliseconds(), TotalMS: now.Sub(r.started).Milliseconds()}
	for _, size := range r.layers {
		stats.DownloadedBytes += size
	}
	if !r.lastByte.IsZero() {
		stats.UnpackTailMS = now.Sub(r.lastByte).Milliseconds()
	}
	switch {
	case stats.Layers == stats.CachedLayers:
		stats.Cache = "hit"
	case stats.CachedLayers > 0:
		stats.Cache = "partial"
	default:
		stats.Cache = "miss"
	}
	return stats
}

// String is a compact form for benchmark output.
func (s PullStats) String() string {
	data, _ := json.Marshal(s)
	return strings.TrimSpace(string(data))
}
