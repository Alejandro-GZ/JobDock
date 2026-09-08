# Projection scatter migration (point 30)

ProjectionScatterWidget uses ECharts scatter with the canvas renderer. The widget
keeps query state, category controls and sample inspection; the pure projection
adapter preserves point identity and coordinates, while engine options own axes,
ticks, tooltips, legends, zoom and pan. No SVG circles or manual scales remain.

## Capacity and data loading

The old widget fetched at most 500 rows and created one SVG circle per point.
The replacement loads up to 20,000 points (40 times the previous limit), using
500-row sampled API pages with offsets and at most four concurrent requests.
The backend's existing deterministic sample order is retained. Cursors are
not used to advance through this non-cursor ordering; repeated cursors are
deduplicated. Cancellation stops subsequent batches. A failed page rejects the
query rather than presenting an incomplete result as a complete load.

The displayed loaded/total count explicitly marks partial datasets as sampled.
There is no additional client downsampling: all valid loaded points reach the
engine. Above 20,000 rows the server sample bounds network, memory and drawing
work. This is not a transactional snapshot of a table receiving new rows;
concurrent appends may change sampled page boundaries. Deduplication prevents
repeated rows, and the display reports the actual valid point count.

Each category uses progressive scatter rendering (2,000 points per chunk,
threshold 3,000, interleaved chunks). ECharts large mode remains disabled because
individual tooltips, selection and Z-based point sizes are retained. Canvas
keeps the DOM bounded instead of allocating a DOM element for each sample.
The tested 21,000-row fixture loads 20,000 points through 40 requests and keeps
fewer than 30 chart descendants. This is a functional capacity check, not a
hardware-independent frame-rate guarantee.

## Preserved semantics and controls

- Finite X/Y coordinates, sample IDs (cursor fallback), label, cluster, color and
  finite optional Z are retained. Z controls the original bounded symbol size.
  Categories use the supplied palette in first-observed order; missing values
  become Unassigned. The color column remains a category, not a CSS override.
- Both domains have the same padded span, and CSS size containers keep the plot
  square on resize. This avoids distorting distances between projected points.
- Linked inside dataZoom controls both axes: wheel/pinch zoom and drag pan.
  Keyboard-accessible Zoom in and Reset view buttons provide centered views.
  The engine scrolling legend toggles categories. Color mode changes persist
  through the existing onUpdate/widget schema without refetching rows.
- Escaped tooltips contain sample ID, coordinates, Z and category metadata.
  Clicking a point updates a persistent inspection summary. A bounded numeric
  input lets keyboard users inspect every loaded sample without 20,000 controls.
  The shared EChart click bridge uses the latest callback and disposes with the
  engine; inspecting a point does not replace options or reset the zoom.
- Loading, errors and empty data have explicit accessible states. Offline reports
  reuse their embedded table pages and require no external service or asset.

Brush selection is deferred: there is no downstream cohort action in the current
widget. Individual sample inspection remains available. The existing backend
sample cap provides the bounded-data strategy without inventing a new reducer.
See the official [scatter/dataZoom example](https://echarts.apache.org/examples/en/editor.html?c=doc-example%2Fscatter-tutorial-dataZoom-3)
for the engine interaction primitives.

## Verification

- TypeScript application and Storybook checks; production, report and Storybook builds.
- 10 unit checks covering sampled pagination, cancellation/failure, categories,
  identity, finite coordinates, Z sizes, equal spans, degenerate data, escaped
  tooltips, progressive options and EChart lifecycle/callbacks.
- 20 light/dark browser cases covering eight stories, 20,000-point capacity,
  bounded DOM, zoom/pan, color switching, keyboard inspection, tooltips, mobile
  resize and axe accessibility.
- Six production lazy-route checks and a network-isolated report with 1,200 points.
- Report runtime: 1,941.70 kB / 634.93 kB gzip; ECharts remains shared and lazy
  in the application. No dependency was added.

Commands from `web`:

```text
npm run lint
npm run typecheck-storybook
npx vitest run src/lib/charts/projection.test.ts src/components/charts/echart.test.tsx
npm run build-storybook
npm run build
npm run test:e2e:storybook -- --grep "widgets-projectionscatterwidget|Projection canvas"
npm run test:e2e:report -- --output=test-results/report
npm run test:e2e:routes -- --grep "Overview defers|A direct lazy|Job Detail loads"
```
