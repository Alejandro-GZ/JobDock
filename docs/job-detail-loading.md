# Job Detail component loading

Point 6 separates the Metrics tab from Job Detail's initial Overview. The
header, attempt selector/history, actions, resource gauges and Misc controls
remain immediately available. Metrics mounts only when its tab is active and
has a local Suspense skeleton, so a pending download does not hide the header
or prevent returning to Overview.

Within Metrics, the template picker is imported on its first opening from
either the page toolbar or the dashboard rail. A closable loading dialog covers
the download. After the first visit it stays mounted while closed, preserving
its search and undo state. The dashboard editor remains within the deferred
Metrics module; its tightly coupled layout/paint state is not split separately.
The small export dialog also stays there; there is no separate report preview
runtime in the live view to defer.

The dashboard loads these renderers only when a configured widget uses them:
distribution, evaluation curve, feature importance, heatmap, observation plot,
partial dependence, projection, regression diagnostics, SHAP, star plot, tabular
charts and live logs. Each widget has its own Suspense placeholder. Basic table,
progress, scalar and confusion matrix widgets remain in the Metrics module.
Opening template previews can load the renderers they depend on.

Local minified production sizes, compared with point 5:

| JavaScript file | Before | After |
| --- | ---: | ---: |
| Job Detail route | 222.76 kB | 17.15 kB |
| Job Detail route, gzip | 64.39 kB | 5.66 kB |
| Metrics module | included in route | 108.86 kB |
| Template picker | included in route | 25.28 kB |

These figures exclude shared dependencies and are not total page transfer
sizes. The main entry remains about 503 kB; this point reduces the additional
work on entering Job Detail and opening simple dashboards.

The export build explicitly inlines dynamic imports into its IIFE. Exported
HTML therefore still includes all required widget code and works without
network access; online splitting must not create external report dependencies.

Verified locally:

- Production builds and Storybook TypeScript check.
- Six production route checks in light/dark, including delayed Metrics and
  template chunks, cancellation, direct URLs and back/forward navigation.
- Network assertions: opening Job Detail does not request Metrics or heavy
  renderers; a table-only dashboard does not request unused charts/logs/templates.
- 56 UI baseline checks with unchanged reference images.
- 23 unit checks covering Job Detail, Metrics live updates/persistence,
  dashboard editing and template application/undo.
- Offline report E2E with plots, confusion matrix and logs, without network.

Run `npm run build`, `npm run test:e2e:routes`, `npm run test:e2e:ui` and
`npm run test:e2e:report` from `web/`. The route checks already run in CI.
