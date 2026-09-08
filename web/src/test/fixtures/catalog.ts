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
  "projection-medium": projectionFixture,
  "projection-single": () => projectionFixture(1),
  "regression-residuals": regressionFixture,
  "shap-attributions": shapFixture,
};
