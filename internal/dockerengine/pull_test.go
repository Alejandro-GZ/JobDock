package dockerengine

import (
	"testing"
	"time"
)

func TestPullRecorderSeparatesOverlappingPhases(t *testing.T) {
	start := time.Unix(0, 0)
	recorder := newPullRecorder(start)
	at := func(ms int, status, id string, total int64) {
		message := pullMessage{Status: status, ID: id}
		message.Progress.Total = total
		recorder.observe(message, start.Add(time.Duration(ms)*time.Millisecond))
	}
	at(100, "Pulling from team/image", "latest", 0)
	at(100, "Already exists", "base", 0)
	at(100, "Pulling fs layer", "a", 0)
	at(100, "Pulling fs layer", "b", 0)
	at(200, "Downloading", "a", 1000)
	at(300, "Downloading", "b", 5000)
	at(600, "Download complete", "a", 0)
	at(700, "Extracting", "a", 1000)
	at(900, "Pull complete", "a", 0)
	at(1200, "Download complete", "b", 0)
	at(1300, "Extracting", "b", 5000)
	at(2000, "Pull complete", "b", 0)
	at(2000, "Status: Downloaded newer image for team/image:latest", "", 0)
	got := recorder.finish(start.Add(2100 * time.Millisecond))
	want := PullStats{Cache: "partial", Layers: 3, CachedLayers: 1, DownloadedBytes: 6000, ResolveMS: 100, DownloadMS: 1000, ExtractMS: 900, UnpackTailMS: 900, TotalMS: 2100}
	if got != want {
		t.Fatalf("got  %s\nwant %s", got, want)
	}
}

func TestPullRecorderClassifiesCache(t *testing.T) {
	start := time.Unix(0, 0)
	hit := newPullRecorder(start)
	hit.observe(pullMessage{Status: "Pulling from team/image", ID: "latest"}, start.Add(5*time.Millisecond))
	hit.observe(pullMessage{Status: "Status: Image is up to date for team/image:latest"}, start.Add(6*time.Millisecond))
	if stats := hit.finish(start.Add(6 * time.Millisecond)); stats.Cache != "hit" || stats.ResolveMS != 5 || stats.UnpackTailMS != 0 {
		t.Fatalf("hit: %s", stats)
	}
	miss := newPullRecorder(start)
	miss.observe(pullMessage{Status: "Pulling fs layer", ID: "a"}, start)
	miss.observe(pullMessage{Status: "Download complete", ID: "a"}, start.Add(time.Millisecond))
	miss.observe(pullMessage{Status: "Pull complete", ID: "a"}, start.Add(2*time.Millisecond))
	if stats := miss.finish(start.Add(2 * time.Millisecond)); stats.Cache != "miss" || stats.Layers != 1 {
		t.Fatalf("miss: %s", stats)
	}
}
