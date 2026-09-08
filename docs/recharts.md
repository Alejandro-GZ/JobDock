# Simple charts (point 24)

`web/src/components/charts/simple-charts.tsx` exports `LineChart`, `AreaChart`,
`BarChart` and `ScatterChart`. All accept `{ result, height? }`: a
`ChartResult<SimpleChartModel>` from the shared chart architecture, and a pixel
height (default 320). The chart fills its parent's width through
`ChartContainer`/`ResponsiveContainer`. Data fetching stays in the caller.

The shared primitive `web/src/components/ui/chart.tsx` was generated with the
shadcn CLI chart registry (MIT), following the
[official integration](https://ui.shadcn.com/docs/components/radix/chart).
Its `cn` import resolves to JobDock's existing utility, and `onResize` is exposed
to the wrappers. Recharts is pinned to
3.10.1 in the manifest and lockfile. Tooltip and legend content use shadcn's
shared components; the tooltip delegates values to the model formatter.

## Data and presentation

- Points have numeric `x` and numeric or null `y`. Timestamp coordinates work
  with a supplied x-axis formatter. Category strings need an adapter to numeric
  positions and a label formatter.
- Nonfinite x values are omitted; null/nonfinite y values create gaps. Zero and
  negative values remain data. Rows align series by ascending x; for duplicate
  x coordinates the last value wins in line/area/bar charts. Scatter keeps
  independent observations at the same x. Inputs are not mutated.
- A series color overrides the model palette, then falls back to five JobDock
  chart CSS variables. Their light/dark values are defined in `styles.css`.
  The shared theme boundary controls theme inheritance; axes and grid use the
  model formatters and theme colors.
- Axis titles include units. Series with incompatible units show an alert:
  these wrappers have one y-axis and do not perform unit conversions. Supply a
  tooltip formatter that includes the desired units. Legend labels follow
  series titles and `legend.visible` controls display.
- Loading, empty and error results use `ChartState`. Ready results with no
  finite observations show an empty state. Recharts' accessibility layer is
  enabled; chart transitions are disabled, including tooltip transitions.
  Resizing dismisses the active tooltip to avoid stale keyboard coordinates;
  the next pointer move or key press restores interaction without losing focus.

These wrappers are available to future widget migrations. Existing widget
renderers are unchanged in this point; Recharts is not imported into the live
application or offline report yet.

## Verification

Stories under `Charts/SimpleCharts` cover all four types, loading, empty, error,
single point, incompatible units, hidden legend and custom color. Unit checks
cover data alignment, duplicates, immutability, missing/invalid values, signs,
palette fallback and units. Browser checks cover both themes, keyboard
tooltips, units, legends, narrow resizing, reduced motion and axe accessibility.

Commands from `web`:

```text
npm run lint
npm run typecheck-storybook
npx vitest run src/lib/charts/simple.test.ts src/lib/charts/adapters.test.ts
npm run build
npm run build-storybook
npm run test:e2e:storybook -- --grep "charts-simplecharts|Simple chart"
```
