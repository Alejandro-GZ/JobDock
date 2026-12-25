# Reusable frontend fixtures

Import from `@/test/fixtures` in unit tests and stories. These TypeScript modules
have no React, MSW, browser, storage or API dependencies. Factories return fresh
objects with stable IDs, values and UTC timestamps; they never use `Date.now()`
or `Math.random()`. `baseline.ts` preserves the original point 2 examples.
Clone those exported baseline objects before modifying them; use factories
for independent mutable copies.

```ts
import { dataGridFixture, curveFixture, timeSeriesFixture } from "@/test/fixtures";
const records = dataGridFixture("large");
const roc = curveFixture("roc_curve", "Classifier A");
const anomalies = timeSeriesFixture(true);
```

## Scenario matrix

| Scenario | Contents / use |
| --- | --- |
| loading | `remoteTableFixture("loading")`; MSW source `fixture-loading` stays pending |
| error | `remoteTableFixture("error")`; MSW source `fixture-error` returns a real HTTP 503 with code/detail |
| empty | Successful table with zero rows and preserved column schema |
| single / small / medium / large | 1 / 24 / 250 / 5,000 rows |
| long-labels | Labels longer than 150 characters, with Unicode |
| negative | All scores below zero |
| missing | Explicit null scores and omitted labels, with nullable columns |
| extreme | Finite values from ±1e-12 to ±1e12, plus zero |
| high-cardinality | 250 distinct categories |
| light / dark | Shared `themes` used by preview toolbar and Playwright projects |

`dataGridFixture(scenario)` supplies data scenarios. `tableFactories` registers
lazy factories under stable source names: `grid-empty`, `grid-single`, etc.
The large fixture does not allocate until requested. DataGrid still requests
50 rows per page (10 in its original default story); this fixture is not a
claim of virtualized rendering or a benchmark.

## ML families

| Factory | Coverage |
| --- | --- |
| `curveFixture` | ROC, precision–recall, calibration; two model shapes; bounded probabilities; computed area summary |
| `confusionFixture` | Imbalanced classes and a zero-support row for normalized rendering |
| `importanceFixture` | 30 signed feature importances and a long label |
| `shapFixture` | 120 signed attributions with feature values and computed mean absolute summaries |
| `regressionFixture` | 80 predictions/observations, signed residuals and calculated RMSE |
| `projectionFixture` | Deterministic embeddings/clusters, including one point and 250 points |
| `distributionFixture` | Samples, bins, quantiles, density and an outlier, with consistent summaries |
| `timeSeriesFixture` | 120 minute-spaced points, summaries and optional anomalies at steps 30 and 80 |

These are synthetic examples for UI development, not measured model results.
The data factories expose domain types; the ObservationPlot story performs
the small view adapter from ISO dates to numeric timestamps and anomaly markers.

## Story integration and checks

MSW routing stays in `src/stories/support/handlers.ts`. A source name selects a
factory; the handler filters/sorts/paginates a fresh copy and preserves the
requested source name so multiple model series have distinct keys. Query and
MSW state reset between stories. No live API is needed.

Run `npm run test:fixtures` for determinism, isolation, shape and mathematical
invariants. Then `npm run typecheck-storybook`, `npm run build-storybook` and
`npm run test:e2e:storybook` verify the actual widgets in both themes.
The explicit error story permits only the browser's HTTP 503 diagnostic and
requires exactly one mocked 503 plus the widget's error message. All other
runtime and console errors still fail. Loading and empty stories assert their
specific state rather than bypassing assertions.

For large datasets, missing values, signs and labels, the underlying widgets
retain their current behavior. Improvements to error UX, charts and
virtualization belong to the later roadmap points.
