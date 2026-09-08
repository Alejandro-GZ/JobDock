# Distribution migration (point 29)

DistributionWidget now delegates visualization to EChart. The pure
`lib/charts/distribution.ts` adapter retains reported observations, and
`lib/charts/distribution-option.ts` supplies engine options. The widget itself
only presents its title, scores, accessible summaries and empty state.

## Choice of chart types

| Existing mode | ECharts implementation | Reason |
| --- | --- | --- |
| Histogram | Custom interval rectangles on numeric axes | Regular category bars would misrepresent unequal bin widths. Each rectangle keeps its actual lower/upper bounds and raw count. |
| Boxplot | Native horizontal boxplot plus scatter outliers | Uses the supplied whiskers, quartiles and median without recomputing statistics. |
| Violin | Custom mirrored density polygon on category lanes | Preserves the existing violin silhouette and per-series peak normalization from reported density samples. |

A density line was considered but would replace the existing mirrored violin
representation. No new chart mode or density estimation is introduced. The
[ECharts custom-series API](https://echarts.apache.org/handbook/en/how-to/custom-series/)
owns coordinate conversion and rendering for the two custom shapes. These small
renderItem functions do not implement axes, ticks, resize, tooltip placement or
legend layout; those are all engine responsibilities. There is no hand-built SVG
in DistributionWidget.

## Data semantics and interaction

- Samples, counts, summary statistics, scores and units are not recomputed.
  Zero-count bins remain zero. Nonfinite/negative counts and invalid intervals
  are omitted; malformed box summaries are rejected instead of reordered.
- Density samples are copied and sorted by x without altering their values or
  the input. Each violin's width is normalized to its own peak, as before;
  widths therefore do not compare sample counts or absolute densities.
- Axis bounds include reported min/max and actual bin/density/outlier extents,
  so a final bin edge or outlier is not clipped out of the numeric range.
- Boxplots have translucent fills to expose medians. Aligned category axes
  prevent native grouped-series offsets from separating boxes and their
  scatter outliers. Engine legend selection hides both parts of a group.
- Source appearance colors override the provided palette. Series identity is
  independent of display names, preserving separate groups. When units differ,
  the shared axis omits its unit as before; each tooltip retains its source unit.
- The ECharts scrolling legend replaces the fixed HTML legend. Tooltips expose
  interval/count, box statistics or outlier values with escaped text and bounded
  wrapping. A violin tooltip explains the density normalization.
- Title and scores remain visible. Screen-reader summaries include source/group,
  count, median, whiskers, units and outliers. Empty or unusable observations
  display an explicit empty state. The existing API/props and dashboard schema
  remain unchanged; data fetching still belongs to the dashboard.

The shared engine supplies theme changes, disposal and responsive sizing.
Animations remain disabled. This migration reuses the ECharts dependency already
included by evaluation curves and feature importance; the widget stays lazy.

## Verification

Fourteen unit checks cover irregular bin bounds/counts, zero bins, supplied box
statistics/outliers, density immutability, colors, groups, units, scores, empty
states and engine lifecycle. Twenty-six light/dark browser cases cover all
three modes, grouped data, unequal bins, custom colors, tooltips, engine legends,
mobile resize and axe accessibility. A geometry assertion verifies that grouped
boxes and outliers have the same vertical center. The offline report renders
all three modes without network access; six production route cases protect
deferred loading.

Commands from `web`:

```text
npm run lint
npm run typecheck-storybook
npx vitest run src/lib/charts/distribution.test.ts src/components/distribution-widget.test.tsx src/components/charts/echart.test.tsx
npm run build-storybook
npm run build
npm run test:e2e:storybook -- --grep "widgets-distributionwidget|Distribution .*uses engine"
npm run test:e2e:report -- --output=test-results/report
npm run test:e2e:routes -- --grep "Overview defers|A direct lazy|Job Detail loads"
```
