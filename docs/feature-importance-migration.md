# Feature importance migration (point 28)

`FeatureImportanceWidget` keeps its table query/controller and the common
importance model. `ImportanceChart` now renders horizontal ECharts bars via
`lib/charts/importance-option.ts`; manual bar widths, positions and zero-line
geometry have been removed. The remaining size calculation allocates enough
vertical space for readable rows in the scrollable container.

## Behavior

- Server sorting remains `sort=value&order=desc`, with the existing signed or
  magnitude ordering flag. Magnitude ordering does not replace signed values
  with absolute values: negative bars still extend left of zero.
- Top 10/20/50/100, pagination, offset reset after count/order changes, method,
  model name, totals and loading/empty/error states are preserved.
- Category order follows the server response. Index-based categories allow
  duplicate feature names without merging their bars.
- The existing palette choices for positive/negative values are retained.
  ECharts and the JobDock theme own axes, ticks, labels and hover emphasis.
- Label space adapts to viewport width and is capped on wide charts. ECharts
  truncates long labels visually. Tooltips retain full feature names, signed
  values, units and methods, with escaped HTML and wrapped text.
- Values remain visible beside bars. A screen-reader list also exposes complete
  feature names and values; the scroll region and existing controls remain
  keyboard accessible. Large top-N views scroll instead of compressing rows.
- The shared EChart wrapper handles resize, theme updates, disposal and motion
  preferences. This renderer disables chart animation.

## Validation

Eleven unit checks cover the common adapters, signed/zero values, duplicate
labels, units, palette choices, responsive label budgets and engine lifecycle.
Twenty-two light/dark browser checks cover default, long-label signed/magnitude,
single-point, all-zero, loading/empty/error variants, full tooltips, keyboard
scrolling, pagination/order/count requests, mobile resize and axe accessibility.
Six production lazy-route checks include the feature-importance chunk. The
network-isolated offline report renders the new bars alongside the other charts.

Production/report and Storybook builds and TypeScript checks pass. ECharts is now
shared between the evaluation and feature-importance widget chunks, while both
widgets remain lazy. Report JS changes from 1,938.43 kB to 1,939.00 kB (633.81 kB
gzip); report CSS is 83.03 kB (14.48 kB gzip).

Commands from `web`:

```text
npm run lint
npm run typecheck-storybook
npx vitest run src/lib/charts/importance-option.test.ts src/lib/charts/adapters.test.ts src/components/charts/echart.test.tsx
npm run build-storybook
npm run build
npm run test:e2e:storybook -- --grep "widgets-featureimportancewidget|Importance bars|Chart adapters preserve|Scrollable feature"
npm run test:e2e:report -- --output=test-results/report
npm run test:e2e:routes -- --grep "Overview defers|A direct lazy|Job Detail loads"
```
