# Common chart architecture (point 23)

The first consumers are FeatureImportanceWidget and RegressionDiagnosticsWidget
(prediction/actual and residual variants). They keep their public props, query
keys, server parameters, palettes and existing renderers. No new chart engine
is introduced in this point.

## Responsibilities

1. **Widget/controller:** selects the source, queries with React Query and owns
   persisted widget options or transient pagination. It calls an adapter and
   passes the result through ChartState. It contains no SVG or chart geometry.
2. **Pure adapter:** receives a domain TablePage and explicit chart options,
   producing a chart model. It selects compatible observations, preserves units,
   groups and domain semantics, and defines formatting and legend entries. It
   never fetches, mutates its input or imports React/a rendering engine.
3. **ChartState:** handles loading, empty, error and ready outcomes and applies
   the theme boundary. Errors are announced as alerts; empty results as status.
   Loading respects reduced motion. A failed request is no longer presented as
   an empty dataset, even if the query still contains stale data.
4. **Renderer:** accepts the adapted model plus explicit interaction callbacks.
   It owns layout, resize observation, marks and pointer/keyboard behavior, with
   no API, React Query, TablePage or DashboardWidget dependency.

Locations:

- `web/src/lib/charts/model.ts`: common contracts and result/theme helpers.
- `web/src/lib/charts/adapters.ts`: importance and regression adapters.
- `web/src/components/charts/chart-state.tsx`: common lifecycle boundary.
- `web/src/components/charts/importance-chart.tsx` and `regression-chart.tsx`:
  current renderer implementations.
- Existing widget files: controllers preserving their external integration.

## Contract

`ChartModel<Point>` defines title, common unit, typed series (id, title, unit,
color, points), palette, x/y axis titles/units/formatters, tooltip formatter,
legend visibility/items and theme. Point types remain specific to a chart family:
importance uses category/value, regression uses x/y/group. This avoids forcing
every future chart through a time-series or Cartesian data shape.

`ChartResult<Model>` is a discriminated union: loading, empty(message),
error(message), ready(model). Renderers only receive a ready model. Adapters can
extend the common model with family-specific fields: importance carries the
server total and method/model metadata; regression carries residual mode and
formatted summary statistics. Formatter functions are in-memory view behavior,
not persisted dashboard configuration or API payloads.

The default theme inherits JobDock's CSS light/dark mode and exposes card,
foreground, muted and border tokens. ChartState applies the mode and surface
colors; existing marks retain JobDock's semantic CSS classes. Existing palettes
remain unchanged. An empty palette falls back to the primary CSS token, avoiding
undefined colors. Future engine wrappers can resolve the same theme tokens for
canvas rather than introducing their own theme contract.

## Data semantics

Importance keeps server ordering and pagination totals and does not turn signed
values into magnitudes. The server continues handling the magnitude option.
Regression preserves group order, actual/prediction axes and both residual sign
conventions. Prediction/actual rendering retains equal plot dimensions; residuals
retain their selected x-axis. Invalid/nonfinite observations are omitted, including
overflowing residual subtraction, instead of producing invalid coordinates.

## Extending the architecture

For current custom-renderer exceptions, use the [custom ML visualization policy](custom-ml-widgets.md)
from point 33. It lists SHAP/STAR domain exceptions, matrix compatibility holds,
required shared infrastructure and the existing reuse gaps. A custom rendering
exception does not exempt ordinary axes, tooltips or sizing from reuse.

For another family, add its point/model types and a pure adapter, then pass the
result to an engine-specific renderer through ChartState. Keep fetching, source
selection and persisted options in the widget. Recharts/shadcn (point 24) and
ECharts (later points) should consume these models without accepting raw API
responses. Existing geometry helpers remain renderer utilities.

## Verification

Four adapter tests cover immutability, server ordering, signs, units, groups,
axis choice, residual conventions, nonfinite values, palette fallback and all
result states. Twenty-six light/dark browser cases cover both widget families,
loading/empty/error, axe accessibility, keyboard access, importance page/count/
magnitude requests and regression resize/tooltips. The offline report renders
both adapted widgets from its embedded snapshot with no network access.
Production/report and Storybook builds and TypeScript checks pass.
