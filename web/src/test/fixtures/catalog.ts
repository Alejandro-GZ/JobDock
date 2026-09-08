import type { TablePage } from "@/types";
import { tables } from "./baseline";
import { curveFixture, importanceFixture, projectionFixture, regressionFixture, shapFixture } from "./ml";
import { dataGridFixture, tableScenarios } from "./scenarios";

// Factories allocate on demand: importing the catalog never generates 5,000 rows.
export const tableFactories: Record<string, () => TablePage> = {
  ...Object.fromEntries(Object.entries(tables).map(([name, data]) => [name, () => structuredClone(data)])),
  ...Object.fromEntries(tableScenarios.map(scenario => [`grid-${scenario}`, () => dataGridFixture(scenario)])),
  "roc-model-a": () => curveFixture("roc_curve"),
  "roc-model-b": () => curveFixture("roc_curve", "Classifier B"),
  "roc-single": () => { const table = curveFixture("roc_curve"); return { ...table, items: table.items.slice(10, 11), total: 1 }; },
  "pr-model-a": () => curveFixture("precision_recall_curve"),
  "calibration-model-a": () => curveFixture("calibration_curve"),
  "importance-signed": importanceFixture,
  "importance-single": () => { const table = importanceFixture(); return { ...table, items: table.items.slice(0, 1), total: 1 }; },
  "importance-zero": () => { const table = importanceFixture(); return { ...table, items: table.items.slice(0, 3).map(item => ({ ...item, values: { ...item.values, value: 0 } })), total: 3 }; },
  "projection-medium": projectionFixture,
  "projection-large": () => projectionFixture(21000),
  "projection-empty": () => projectionFixture(0),
  "projection-single": () => projectionFixture(1),
  "regression-residuals": regressionFixture,
  "regression-reverse": () => { const table = regressionFixture(); table.metadata = { ...table.metadata, residual_definition: "prediction_minus_actual" }; table.columns[0].unit = "ms"; return table; },
  "regression-single": () => { const table = regressionFixture(); table.items = table.items.slice(0, 1); table.items[0].values = { actual: 0, prediction: 0 }; table.total = 1; return table; },
  "shap-attributions": shapFixture,
};
