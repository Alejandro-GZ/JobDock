package store

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/jobdock/jobdock/internal/domain"
)

func TestMetricSeriesAutoKeepsShortSeriesWholeAndEverySeriesPresent(t *testing.T) {
	ctx := context.Background()
	repository, _, job, attemptID := messagingStore(t)
	base := time.Now().UTC().Add(-time.Hour).Truncate(time.Second)
	var samples []domain.MetricSample
	add := func(name string, count int, spacing time.Duration) {
		for index := range count {
			step := int64(index + 1)
			samples = append(samples, domain.MetricSample{JobID: job.ID, AttemptID: attemptID, Name: name, Value: float64(index), Step: &step, CapturedAt: base.Add(time.Duration(index) * spacing)})
		}
	}
	add("a-long", 500, 5*time.Second)
	add("b-short", 24, 100*time.Millisecond)
	add("c-long", 500, 5*time.Second)
	if err := repository.AppendMetricSamples(ctx, samples); err != nil {
		t.Fatal(err)
	}
	cursor, err := repository.LatestSeriesCursor(ctx, job.ID, attemptID)
	if err != nil {
		t.Fatal(err)
	}
	series, err := repository.MetricSeriesAuto(ctx, job.ID, attemptID, []string{"a-long", "b-short", "c-long"}, base, base.Add(time.Hour), 60, 100, cursor)
	if err != nil || len(series) != 3 {
		t.Fatalf("series=%d error=%v", len(series), err)
	}
	for _, item := range series {
		last := item.Points[len(item.Points)-1]
		if item.Name == "b-short" && (len(item.Points) != 24 || last.Value != 23) || item.Name != "b-short" && (len(item.Points) > 102 || len(item.Points) < 40 || last.Value < 480) {
			t.Errorf("%s has %d points ending in %v", item.Name, len(item.Points), last.Value)
		}
	}
}

func TestTableSamplesKeepRowOrderAndSearchIgnoresCase(t *testing.T) {
	ctx := context.Background()
	repository, _, job, attemptID := messagingStore(t)
	rows := make([]map[string]any, 300)
	for index := range rows {
		rows[index] = map[string]any{"position": index, "city": fmt.Sprintf("City %d", index), "valid": index%2 == 0}
	}
	if err := repository.AppendTable(ctx, domain.TableObservation{JobID: job.ID, AttemptID: attemptID, Name: "curve", Columns: []domain.TableColumn{{Name: "position", Type: "number"}, {Name: "city", Type: "string"}, {Name: "valid", Type: "boolean"}}, Rows: rows}); err != nil {
		t.Fatal(err)
	}
	page, err := repository.Table(ctx, job.ID, attemptID, "curve", TableQuery{Limit: 50, Sample: true})
	if err != nil || len(page.Items) != 50 || page.Total != 300 {
		t.Fatalf("items=%d total=%d error=%v", len(page.Items), page.Total, err)
	}
	previous := -1.0
	for _, item := range page.Items {
		position := item.Values["position"].(float64)
		if position <= previous {
			t.Fatalf("row %v follows %v", position, previous)
		}
		previous = position
	}
	if page.Items[0].Values["position"] != 0.0 || previous != 299 {
		t.Fatalf("the sample spans %v to %v", page.Items[0].Values["position"], previous)
	}
	for search, want := range map[[2]string]int64{{"city", "cITY 29"}: 11, {"valid", "tru"}: 150} {
		page, err = repository.Table(ctx, job.ID, attemptID, "curve", TableQuery{Limit: 5, Search: map[string]string{search[0]: search[1]}})
		if err != nil || page.Total != want {
			t.Errorf("search %v found %d rows, want %d (%v)", search, page.Total, want, err)
		}
	}
}
