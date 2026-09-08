# Regression diagnostics migration (point 31)

RegressionDiagnosticsWidget retains its query/controller and existing pure
regressionChart adapter. RegressionChart now renders through EChart, replacing
its manual SVG, ResizeObserver, scales and ticks. The default engine renderer
is SVG, appropriate for the existing 500-row query limit.

## Reusable layers

`lib/charts/regression-option.ts` separates grouped scatter observation layers,
an independent reference layer, diagnostic domains and the complete engine option.
Both diagnostic views reuse the scatter layers. The reference layer is a silent
ECharts markLine on an independent series, so hiding observation groups never
hides the reference or changes the fixed diagnostic domains.

- Prediction versus actual: X is observed/actual, Y is prediction. A common
  padded domain includes zero, and the CSS size container makes the viewport
  square. Equal grid margins preserve equal scales and a 45-degree identity line.
- Residuals: X follows residual_x_axis (actual or prediction). Y preserves the
  adapter's actual_minus_prediction or prediction_minus_actual definition,
  rather than trusting an unrelated residual column. The reference is Y = 0,
  included in the padded Y domain. This view fills the rectangular widget.

Padding retains the previous extent policy. The adapter still rejects nonfinite
coordinates and overflowing residuals, retains first-observed group order and
palette colors, and formats units and numeric metadata summaries. Empty and
coincident domains remain finite and nonzero.

## Interaction and compatibility

ECharts supplies responsive axes, ticks, grouped hover emphasis, confined escaped
tooltips and a scrolling interactive legend. Axis titles retain the configured
basis, residual definition and units. Summary values remain visible above the
chart; an accessible list contains every plotted observation and its formatted
group/coordinates. The shared EChart boundary owns initialization, inherited
theme updates, resize and disposal. Animation is disabled.

The public widget props, persisted dashboard schema, API request, 500-row limit,
query key and explicit loading/error/empty states remain unchanged. Both views
render from embedded table data in offline reports. No dependency was added.

## Verification

- Application and Storybook TypeScript checks; production/report and Storybook builds.
- 15 unit checks: domain adapters, both residual definitions and X bases, group
  colors, identity/zero references, units, summaries, tooltip escaping, finite
  degenerate domains and the shared engine lifecycle.
- 24 light/dark browser cases: nine stories, group tooltips, legend toggles with
  retained reference lines, square prediction sizing, mobile resize and axe audits.
- Six lazy-route checks, including the regression widget chunk, and a
  network-isolated report rendering both diagnostics with 400 observations.
- Visual inspection of mobile prediction and residual views in light/dark themes.
- Report runtime: 1,941.25 kB (634.84 kB gzip), slightly below point 30.

Commands from `web`:

```text
npm run lint
npm run typecheck-storybook
npx vitest run src/lib/charts/regression-option.test.ts src/lib/charts/adapters.test.ts src/components/charts/echart.test.tsx
npm run build-storybook
npm run build
npm run test:e2e:storybook -- --grep "widgets-regressiondiagnosticswidget|Regression .*preserves|Chart adapters preserve"
npm run test:e2e:report -- --output=test-results/report
npm run test:e2e:routes -- --grep "Overview defers|A direct lazy|Job Detail loads"
```
