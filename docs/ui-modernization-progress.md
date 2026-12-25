# UI modernization progress

The source roadmap is preserved in [ui-modernization-backlog.md](ui-modernization-backlog.md).
Use its original point numbers (1–61) and phase numbers (0–14; 15 phases total).
Each completed point gets its own verified commit.

## Phase 0 — Baseline

- Point 1: implemented. 56 Chromium E2E cases, 60 checked-in reference images,
  desktop/mobile and light/dark, deterministic API fixtures, runtime error checks
  and a dedicated CI job. See [ui-baseline.md](ui-baseline.md) for coverage,
  limitations and commands. `npm run lint` and the UI suite pass locally.

## Phase 1 — Component tooling

- Point 2: implemented. Storybook 10.6 with React + Vite, existing Tailwind/theme,
  39 stories covering 19 components, interactive MSW table mocks and a CI smoke
  suite for both themes. See [storybook.md](storybook.md).
- Point 3: implemented. Reusable typed fixtures under `web/src/test/fixtures`,
  loading/empty/error states, 1–5,000 rows, labels/signs/missing/extreme/category
  cases and ML families. The catalog now has 64 stories including time series
  and anomaly markers. Verified locally: 42 fixture tests, 138 Storybook browser
  checks, TypeScript and Storybook build. Fixture/browser checks run in CI.
- Point 4: implemented. Storybook accessibility addon and mandatory axe audits
  across all 64 stories in both themes, with no rule exceptions. Fixed roles,
  names, contrast, nested controls and numeric progress semantics; added keyboard
  and focus tests. Verified: 148 Storybook checks, 56 UI baseline checks, offline
  report, TypeScript and both builds. The 178-test unit suite had one ambiguous
  selector after naming an SVG; its corrected six-test file passes on rerun.
  See [accessibility.md](accessibility.md).

## Phase 2 — Code splitting and initial loading

- Point 5: implemented. 12 lazy route views, eager Dashboard and shared themed
  Suspense skeleton inside the app shell. Entry JavaScript falls from 868.78 to
  503.30 kB (261.51 to 160.43 kB gzip). Verified: production builds, 4 production
  route checks, 56 unchanged UI baseline cases and 2 App tests. See
  [route-loading.md](route-loading.md).
- Point 6: implemented. Metrics loads on tab activation, templates on first
  opening, and 12 heavy renderers on widget use. Job Detail's own route chunk
  falls from 222.76 to 17.15 kB. Verified: builds/types, 6 production route checks,
  56 unchanged UI cases, 23 component tests and the offline report. See
  [job-detail-loading.md](job-detail-loading.md).

## Phase 3 — Animation system

- Point 7: implemented. Motion 13.2.0, shared provider, 150/220 ms timing,
  layout spring and fade/slide/scale/layout/enter-exit/panel helpers. Reduced
  motion responds to preference changes without reload. Six Storybook examples
  and [animation conventions](motion.md) establish the standard for new work.
  Verified: production and Storybook builds/types, 170 Storybook checks with
  axe, 6 production route checks and 56 unchanged UI baseline cases. Also fixed
  the Storybook 10 manual-audit setting to use globals, preventing concurrent
  axe runs without disabling any rules. Entry grows by about 1.09 kB minified.
- Point 8: implemented. Overview's Pool Usage, Jobs and selected node/job
  telemetry use AnimatePresence, short vertical slides, fades and the shared
  spring. Exiting panels become inert immediately; reduced motion is instant.
  Telemetry now stays clear of the desktop sidebar. Verified: production build,
  14 production browser checks and 2 topology tests. The UI baseline had 54
  passes and two captures of the lazy template skeleton; waiting for the loaded
  picker fixes the race, with all four affected device/theme cases passing on
  rerun and no reference changes. See [Overview motion](overview-motion.md).
- Point 9: implemented. New Job panels and the active-step indicator animate
  with shared Motion timing, preserving mounted controls and form state.
  Measured height transitions follow dynamic content; inactive panels are hidden
  and inert, step changes manage focus, and reduced motion is immediate.
  Verified: production/report builds, 8 new production browser checks, 8 existing
  New Job baseline cases without reference changes and 3 unit tests. See
  [New Job motion](new-job-motion.md).
- Point 10: implemented. Dashboard editor tiles use the shared layout spring
  and insertion/removal fades; popLayout frees grid cells during exits. Native
  drag and pointer resize disable animation across the grid, with immediate
  previews and normal animation restored at completion. Reduced motion and
  non-editing views remain immediate. Verified: builds/types, 22 component
  tests, 4 production browser checks, 4 unchanged baseline cases and the offline
  report. See [Dashboard layout motion](dashboard-layout-motion.md), including
  the measured standalone-report bundle increase from the shared component.
- Point 11: implemented. Locally adapted Motion Primitives Dialog animation
  for widget data/appearance configuration and the template picker, retaining
  Radix modal behavior and shared reduced-motion timing. Added opener focus
  restoration across deferred loading and documented candidate selection and
  MIT provenance. Verified: builds/types, 8 production browser cases with axe
  and focus checks, 22 component tests, 4 unchanged baseline cases and offline
  report. Initial timeout failures pass when suites run sequentially. See
  [Motion Primitives](motion-primitives.md).
- Point 12: implemented. Selected and locally adapted Magic UI Number Ticker
  for CPU, memory and GPU percentages in Pool Usage and telemetry panels.
  Initial values remain immediate; updates animate with the shared spring while
  accessible values update directly. Reduced motion also disables the gauge
  arc transition. Invalid telemetry is unavailable rather than a NaN meter.
  Verified: production/report and Storybook builds, 4 live-telemetry browser
  cases with axe, 6 Storybook checks, 4 unchanged Overview baseline cases and
  3 gauge tests. Candidate decisions and MIT provenance are in [Magic UI](magic-ui.md).

## Phase 4 — Forms

- Point 13: implemented. React Hook Form, Zod and the resolver integration,
  reusable accessible Field/FormField primitives and explicit server error
  mapping. Create user is the small migrated pilot, with validation, pending
  state, failure/retry and clean dialog reset. Conditional fields, dynamic
  arrays, transformed output and defaults are documented in [Forms](forms.md).
  Verified: production/report build, TypeScript lint, 5 unit checks, 4 production
  browser cases with axe and 4 unchanged Users visual baseline cases.
- Point 14: implemented. Login uses the shared React Hook Form/Zod pattern with
  required fields, accessible backend errors, awaited submitting state, autofocus
  and Enter submission. Exact credentials and the requested route are preserved.
  Login loads lazily to keep form dependencies out of the authenticated entry.
  Verified: production/report build, 5 unit checks and production browser checks
  for Login, Create user and lazy routes. See [Forms](forms.md).
- Point 15: implemented. New Build and the source fields in New Job use React
  Hook Form/Zod: name, archive, mode, Dockerfile/context paths and OCI fields.
  Form values, preparation mutation state and detected build/plan state are
  separate; detection, confirmation and managed-image submission are preserved.
  Verified: production/report build, 9 unit checks, 16 build browser cases with
  axe, 8 existing motion cases and 8 unchanged wizard baseline cases. See
  [Build forms](build-forms.md).
- Point 16: implemented. Complete New Job schema covering execution, resources,
  hardware affinity, environment/labels/selectors, secrets, registry and input
  files, with inventory-aware refinements and API serialization. Final submission
  validates before confirming builds or creating jobs. Verified: 35 unit checks,
  production/report build, 16 production browser cases and 8 unchanged wizard
  baseline/retention cases. See [New Job schema](new-job-schema.md).
- Point 17: implemented. New Job now has one React Hook Form source for all
  editable values, with useFieldArray editors for environment, labels, selectors
  and secrets. Files remain real File objects in form state. Per-step validation,
  error focus and server retries preserve the existing execution/API flows.
  Verified: production/report build, 35 unit checks, 28 production browser cases
  with axe/motion coverage and 8 unchanged baseline/retention cases. See
  [New Job form](new-job-form.md).

## Phase 5 — Data tables

- Point 18: implemented. TanStack Table 9 with a reusable JobDock DataTable,
  typed column definitions, custom cells, sorting, filtering, visibility,
  pagination, grouped headers and loading/empty states. Server mode accepts
  controlled state, page rows and total without backend coupling. Verified:
  production/report and Storybook builds, TypeScript checks, 4 unit tests and
  16 light/dark browser checks with axe and mobile interactions. See
  [Reusable data table](data-table.md).
- Point 19: implemented. Optional TanStack Virtual renderer with a 100-row
  threshold, sticky headers, fixed/dynamic row sizing, configurable overscan and
  viewport resize support. Small pages keep ordinary rendering. Verified:
  production/report and Storybook builds, TypeScript checks, 4 unit tests and
  26 browser checks with axe, including 5,000-row scrolling, bounded DOM counts,
  keyboard access and mobile resize. See [Virtual rows](data-table.md#virtual-rows-point-19).
- Point 20: implemented. DataGridWidget delegates sorting, filters, visibility
  and pagination to the shared TanStack Table in server mode, preserving the
  external props/API and persisted widget settings. Units, formatting, density,
  striped rows and keyboard column selection remain available. Verified:
  production/report and Storybook builds, TypeScript checks, 6 unit checks,
  66 browser checks with axe and offline report pagination/filtering. See
  [DataGrid migration](data-grid-migration.md), including bundle impact.
- Point 21: implemented. DataGridWidget virtualizes page responses with at least
  100 rows, preserving density, stripes, sticky headers, horizontal scrolling,
  filters, column selection and keyboard controls. Its viewport fills the widget
  body. Verified: production/report and Storybook builds, TypeScript checks,
  6 unit checks, 78 light/dark browser checks with axe and bounded row counts,
  plus offline rendering of a 400-row table. See
  [DataGrid virtualization](data-grid-virtualization.md).
- Point 22: implemented. Shared shadcn DataGridToolbar with server-backed
  column search, active-filter count, clear filters, column visibility, density,
  row count and reset view. Advanced filters move out of headers and include
  hidden columns. Verified: production/report and Storybook builds, TypeScript
  checks, 6 unit checks, 80 light/dark browser checks with axe and offline report
  filtering/pagination/virtualization. See [DataGrid toolbar](data-grid-toolbar.md).

## Phase 6 — Chart architecture

- Point 23: implemented. Common typed chart models, lifecycle/theme boundary
  and pure domain adapters, used by FeatureImportanceWidget and
  RegressionDiagnosticsWidget. Controllers keep API/query state; renderers own
  geometry and interactions. Units, palettes, tooltips, legend, axis formatting
  and residual semantics remain explicit. Verified: production/report and
  Storybook builds, TypeScript checks, 4 adapter tests, 26 light/dark browser
  cases with axe and both widgets in the offline report. See
  [Chart architecture](chart-architecture.md).
- Point 24: implemented. Recharts 3.10.1 with shadcn ChartContainer, tooltip
  and legend primitives; reusable line, area, bar and scatter wrappers consume
  the common chart model. JobDock light/dark palettes, units, responsive sizing,
  keyboard interaction and loading/empty/error states are shared. Resize
  dismisses stale tooltips without losing keyboard focus. Verified: production/
  report and Storybook builds, TypeScript checks, 6 unit checks and 30 light/dark
  browser cases with axe and narrow-screen interaction. See [Simple charts](recharts.md).
- Point 25: implemented. Apache ECharts 6.1.0 with an internal EChart component
  for SVG/canvas initialization, container resize, disposal, theme replacement,
  complete option updates, accessible loading and live reduced-motion support.
  Hidden containers defer initialization; StrictMode and remounts clean up every
  instance and observer. Verified: production/report and Storybook builds,
  TypeScript checks, 4 lifecycle unit tests and 14 light/dark browser cases with
  axe, mobile resize and hidden panel/option/theme/loading/remount interactions.
  See [ECharts engine boundary](echarts.md).
- Point 26: implemented. Central JobDock ECharts theme maps CSS variables to
  backgrounds, typography, axes, grids, tooltips, legends, palettes, emphasis
  and split lines. Scoped colors resolve to sRGB for SVG/canvas; root/ancestor
  theme changes update the existing engine via setTheme. Loading colors follow
  the theme and system mode now responds to OS color-scheme changes. Verified:
  production/report and Storybook builds, TypeScript checks, 5 unit tests and
  18 light/dark browser cases with axe, canvas pixels, SVG palettes, tooltips,
  CSS overrides and preserved instance identities. See [JobDock ECharts theme](echarts.md#jobdock-theme-point-26).
- Point 27: implemented. EvaluationCurveWidget delegates ROC, precision–recall
  and calibration rendering to ECharts, with no manual SVG geometry. Pure
  adapters preserve source identity, point order, thresholds, colors and summary
  metadata. Includes tooltips, hover emphasis, keyboard model toggles, reference
  diagonals, responsive sizing and explicit async states. Verified: production/
  report and Storybook builds, TypeScript checks, 16 unit/integration checks,
  28 light/dark browser checks with axe, 6 lazy-route checks and all three curves
  in the network-isolated offline report. See [Evaluation curves](evaluation-curves.md)
  for behavior and the first production ECharts bundle cost.
- Point 28: implemented. FeatureImportanceWidget renders horizontal ECharts
  bars, preserving server sorting, signed values, top-N, pagination, method,
  model metadata and async states. Responsive labels, full escaped tooltips,
  readable scrolling and a screen-reader data list replace manual bar geometry.
  Verified: production/report and Storybook builds, TypeScript checks, 11 unit
  checks, 22 light/dark browser cases with axe, 6 lazy-route checks and the new
  bars in the network-isolated offline report. See [Feature importance migration](feature-importance-migration.md).
- Point 29: implemented. DistributionWidget delegates histograms, native boxplots
  with scatter outliers and approximate violins to ECharts. Pure adapters preserve
  reported bins, quartiles, whiskers, density, groups, colors, units and scores.
  Engine axes, resize, escaped tooltips and scrolling legends replace manual SVG
  infrastructure; accessible summaries and empty states remain explicit. Verified:
  production/report and Storybook builds, TypeScript checks, 14 unit checks,
  26 light/dark browser cases with axe and grouped box/outlier alignment, 6 lazy-route
  checks and all three modes in the network-isolated offline report. See
  [Distribution migration](distribution-migration.md).
- Point 30: implemented. ProjectionScatterWidget uses ECharts canvas scatter with
  progressive rendering, category colors, escaped tooltips, linked zoom/pan and
  keyboard sample inspection. Equal axis spans and a square viewport preserve
  projection distances. Bounded sampled API pagination raises capacity from 500
  to 20,000 points while keeping fewer than 30 chart DOM nodes. Verified:
  production/report and Storybook builds, TypeScript checks, 10 unit checks,
  20 light/dark browser cases with axe, 6 lazy-route checks and a 1,200-point
  network-isolated offline report. See [Projection scatter migration](projection-scatter-migration.md).
- Point 31: implemented. RegressionDiagnosticsWidget uses reusable ECharts
  scatter and independent reference layers for observed/predicted values and
  residuals. Preserves residual sign/basis, equal prediction scales, group colors,
  units and summaries; engine axes, ticks, tooltips and legends replace manual SVG.
  Verified: production/report and Storybook builds, TypeScript checks, 15 unit
  checks, 24 light/dark browser cases with axe, 6 lazy-route checks and both views
  in the network-isolated report. See [Regression diagnostics migration](regression-diagnostics-migration.md).
- Point 32: evaluated and closed; production HeatmapWidget retained. An isolated
  Storybook comparison measures current SVG, ECharts SVG and canvas at 8/32/128
  rows and columns in both themes. Canvas is about 3.9–4.0 times faster at 128×128
  with 10 DOM nodes versus 49,193, but the native candidate loses null hatching
  and nonuniform gradient offsets. Migration therefore fails the compatibility
  gate. Raw timings, paired screenshots, current limitations and future parity
  requirements are committed. Verified: application/Storybook TypeScript,
  Storybook build, 3 existing unit tests and 2 browser comparison runs covering
  54 remount measurements, six visual scenarios, tooltips, mobile views and axe.
  See [Heatmap evaluation and decision](heatmap-evaluation.md).
- Point 33: documented and closed. Explicit custom-renderer exceptions cover
  SHAP beeswarm and STAR domain behavior, with conditional heatmap and confusion
  matrix compatibility holds. Standard SHAP bars, partial-dependence curves and
  generic chart modes receive no blanket exception. The policy requires shared
  theme, tooltips, axis utilities, formatters and responsive sizing, and records
  existing reuse gaps separately from the target contract. Verified: source and
  local-link review, 5 existing STAR/heatmap tests and a clean documentation diff.
  See [Custom ML visualization policy](custom-ml-widgets.md). Phase 6 is complete.

## Phase 7 — Dashboard layout engine

- Point 34: implemented and evaluated. Isolated eight-widget Storybook prototype
  uses React Grid Layout 2.2.4 with 12/6-column layouts, edit gating, header drag,
  min/max resize, collision modes, vertical compaction and validated JSON restore.
  Displacement requires compaction: the tested noCompactor/unblocked-resize
  combination can overlap, so the prototype couples those controls safely.
  Compatibility notes distinguish direct geometry mapping from legacy grids,
  packing, pixel sizing, constraints and breakpoint persistence. Verified:
  Storybook TypeScript/build, production/report builds and 6 light/dark browser
  checks with axe, mobile bounds, restoration and no-overlap assertions.
  See [React Grid Layout prototype](react-grid-layout-prototype.md).
- Point 35: implemented. Pure dashboardWidgetsToLayout/layoutToDashboardWidgets
  functions preserve IDs, exact geometry, widget order and domain metadata,
  applying trusted per-widget constraints. Atomic validation rejects incomplete
  layouts, duplicate/unknown IDs, unsafe geometry, bounds violations, collisions
  and unnormalized legacy grids; no silent packing or deletion occurs. The RGL
  prototype now uses the adapter for initialization and JSON restore. Verified:
  25 adapter and 6 existing helper tests, TypeScript checks, production/report and
  Storybook builds, and 6 light/dark browser cases. See
  [Dashboard layout adapter](dashboard-layout-adapter.md).
- Point 36: implemented. Production and offline dashboards render through RGL
  with explicit positions, grip-only internal drag, keyboard movement, blocked
  collisions and preserved holes. Final geometry passes through the adapter and
  existing save callback; canonical valid positions survive reload. Native widget
  and appearance palette drag stays separate. RGL replaces the Motion positional
  wrapper; direct manipulation and reduced motion suppress CSS transitions.
  Verified: 32 unit tests, TypeScript checks, production/report builds, four
  light/dark browser interaction runs and the offline report. See
  [Dashboard RGL integration](dashboard-rgl-integration.md).
- Point 37: implemented. RGL owns the southeast resize handle and live geometry,
  with edit gating, existing 1–12 cell bounds and collision blocking. Preview does
  not persist until release; final dimensions pass through the adapter and survive
  reload without moving neighbours. Removed manual pointer listeners, rounding and
  the custom resize packing helper. Verified: 32 unit tests, TypeScript checks,
  production/report builds, four light/dark browser interaction runs covering both
  motion preferences, minimum/maximum sizes, collisions and persistence, plus the
  offline report. See [Dashboard RGL integration](dashboard-rgl-integration.md).
- Point 38: implemented. Four container breakpoints generate tablet/mobile views
  from canonical desktop geometry using RGL compaction. Compact widgets have
  readable minimum heights, mobile uses one column, and the dashboard scrolls
  vertically. Breakpoint changes never save geometry; desktop holes are preserved.
  Independent compact editing is deferred: the canonical editor requires a 1280px
  viewport and smaller screens show an explanatory notice. The job header wraps
  on mobile. Verified: 37 unit tests, TypeScript checks, production/report builds,
  six light/dark browser scenarios and the offline report. See
  [Dashboard RGL integration](dashboard-rgl-integration.md).
- Point 39: implemented. The persisted schema is unchanged and needs no migration.
  Fixtures of two-, four- and twelve-column dashboards from earlier releases load
  without losing widgets or sources, and stay stable after being saved again.
- Dashboard editor pass (outside the numbered plan): push/swap collisions, more
  resize handles, live widgets while editing, a docked inspector, a searchable widget
  library, undo/redo, duplicate, temporary time range, shared crosshair, expand and
  CSV export. Very small values no longer read as 0. See
  [Dashboard layout engine](dashboard-rgl-integration.md).
- General UI pass (outside the numbered plan): readable statuses, relative dates,
  row action menus, shared loading/empty/error states, revoke confirmation for
  tokens, a build log that follows output, and list pages that fit on mobile. List
  pages keep their action in the table header and have no title, as decided earlier.
- Later addition: shared filters and a slicer widget. See [Dashboard filters](dashboard-filters.md).

## Phase 8 — dnd-kit

- Point 40: implemented. Widgets are dragged from the library with dnd-kit, with
  pointer, touch and keyboard sensors, a preview of the final position, a drag
  overlay and announcements. No HTML5 `dataTransfer` or MIME strings remain.
- Point 41: implemented. Colors, palettes and the "clear" swatch use the same
  context. Only compatible widgets accept a drop, and the target is outlined.

## Phase 9 — Design system and blocks

- Point 42: documented in the [Blocks audit](shadcn-blocks-audit.md).
- Point 43: implemented. The shell uses `Sheet` and `DropdownMenu`; the rail also
  opens on keyboard focus, and phones get the account menu.
- Point 44: implemented. `EmptyState` with a secondary action, used by lists, tables
  and the empty dashboard.
- Point 45: implemented. `PageHeader` in the detail and creation pages. List pages
  keep no title, as decided earlier, so the backlog's "same pattern in Jobs, Builds,
  Nodes, Secrets, Tokens and Audit" applies to their detail pages only.
- Point 46: implemented. One table maps every status to color, icon and animation.

## Phase 10 — Productivity

- Point 47: implemented. Command palette with Ctrl/Cmd+K, loaded on first use.
- Point 48: implemented. Job, build and node pages add their own actions.

## Phase 11 — Loading and errors

- Point 49: implemented. Skeletons shaped like the content they replace.
- Point 50: implemented. `AsyncState` and `TableState`; no list fails silently.
- Point 51: implemented. A failed refresh keeps the last data and says it may be old.
  Moving between nodes no longer shows the previous node's data.

## Phase 12 — Performance

- Point 52: implemented. `npm run bundle` reports size by area and writes a treemap.
- Point 53: implemented. Budgets in `web/bundle-budget.json`; CI warns.
- Point 54: implemented. Only the ECharts parts in use are loaded (380 to 217 kB
  gzip), and the overview and setup pages load on demand. Initial load went from
  about 212 to 168 kB.
- Point 55: implemented. `npm run test:perf` measures 20, 40 and 64 widgets. The
  backlog asks for 100, which neither the editor nor the server allows. There is no
  comparable measurement from before the new engines.

## Phase 13 — Accessibility

- Point 56: done. See the [Keyboard audit](keyboard-audit.md), which lists what it
  found and fixed.
- Point 57: implemented. Reduced motion is applied globally.

## Phase 14 — Consolidation

- Point 58: implemented. Removed `responsivePlotBox`, `ChartBox`, the unused
  `TimeSeriesChart`, the grid prototype and several helpers without consumers.
  Checkpoint markers in `ObservationPlot` gained the label and keyboard access that
  only the removed chart had.
- Point 59: implemented. RGL moves and resizes; dnd-kit brings things in. The old
  drag state and layout helpers are gone.
- Point 60: implemented. Key/value rules live once in `lib/pairs.ts`. Migrated forms
  have no duplicate state or validators.
- Point 61: documented in [Frontend architecture](frontend-architecture.md).

All 61 points are closed. Results on GitHub Actions are confirmed after each push.
