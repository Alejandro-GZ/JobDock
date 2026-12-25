# Component development with Storybook

Roadmap phase 1, point 2. Storybook runs independently of the JobDock backend.

```sh
cd web
npm ci
npm run storybook
```

Open http://localhost:6006. Use the theme toolbar to switch between light and
dark. The preview uses JobDock's actual ThemeProvider, CSS variables, global
font stack and Tailwind CSS 4. Widgets have a 420-pixel-high
container; resize the browser to inspect their responsive behavior.

## Catalog

These components have stories, among others:

- UI: Button, Badge, StatusBadge, AsyncState, Dialog, Sheet, Tooltip.
- Monitoring: ResourceGauge, HeartbeatIndicator.
- Tables: JobTable, DataGridWidget.
- Visualizations: ConfusionMatrixWidget, DistributionWidget,
  EvaluationCurveWidget, FeatureImportanceWidget, HeatmapWidget, ProgressWidget,
  ProjectionScatterWidget, RegressionDiagnosticsWidget, ShapSummaryWidget,
  TabularChartWidget, SlicerWidget, ObservationPlot.

Variants include ROC/PR/calibration, histogram/boxplot/violin, normalized
confusion matrix, correlation heatmap, cluster projection, regression residuals,
donut chart, completed progress, resource pressure and disabled controls.

## Data and interactions

Reusable typed data lives in `web/src/test/fixtures/`; see its
[fixture catalog](../web/src/test/fixtures/README.md) for sizes, edge cases,
remote states and ML families. `src/stories/support/data.ts` keeps only the
story widget builder and re-exports baseline examples.
Pure widgets receive their real props; API-backed widgets use MSW's service
worker and the real API/query code. `handlers.ts` implements table filtering,
sorting and pagination. Unknown API requests fail instead of reaching a backend.
The worker is served only from `.storybook/public`, outside production's public
directory. All added packages are development dependencies.

The shared preview supplies an isolated QueryClient, MemoryRouter and
TooltipProvider. Query state resets between stories. Widget `onUpdate` writes
back to Storybook args, so column sorting, SHAP mode, feature controls and other
configuration changes remain interactive. Job actions are spies: they appear
in Storybook's action log and do not mutate real jobs. Router links stay inside
the preview; it is a component catalog, not the full application.

## Verification

```sh
npm run typecheck-storybook
npm run test:fixtures
npm run build-storybook
npx playwright install chromium
npm run test:e2e:storybook
```

The static build goes to ignored `web/storybook-static/`. Playwright discovers
every story in the built index and renders it in both themes. It rejects runtime
and console errors and API responses that escape MSW. Additional tests cover
DataGrid filtering/pagination/sort, Dialog/Sheet focus restoration, and SHAP
mode changes. These interactions run in light only, except for overlays, whose
contrast is audited in both themes. Screenshots and failure traces are saved under
`web/test-results/storybook/`. CI builds the catalog and runs these checks.
The suite also enforces [point 4's accessibility checks](accessibility.md),
including axe audits and keyboard/focus interactions. It does not replace
point 1's visual regression references.

After upgrading MSW, regenerate its checked-in worker with
`npx msw init .storybook/public --save` and rebuild the catalog.

`Foundations/Motion` adds six interactive examples for the shared
[animation conventions](motion.md). The preview uses the same MotionProvider
as the app, and the browser suite checks normal and reduced-motion behavior.

Configuration follows the official [React + Vite framework](https://storybook.js.org/docs/get-started/frameworks/react-vite)
and [Vite builder](https://storybook.js.org/docs/builders/vite) documentation.
