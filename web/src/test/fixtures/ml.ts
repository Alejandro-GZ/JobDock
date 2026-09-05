import type { DistributionObservation, MatrixObservation, MetricSeries, TablePage } from "@/types";
import { makeTable } from "./scenarios";
import { timestamp } from "./baseline";

const numeric = (...names: string[]) => names.map(name => ({ name, type: "number" as const }));
const categorical = (name: string) => ({ name, type: "string" as const });

export function curveFixture(type: "roc_curve" | "precision_recall_curve" | "calibration_curve", model = "Classifier A", count = 21): TablePage {
  if (!Number.isInteger(count) || count < 2) throw new Error("Curves require at least two points");
  const [x, y] = type === "roc_curve" ? ["fpr", "tpr"] : type === "precision_recall_curve" ? ["recall", "precision"] : ["predicted_probability", "observed_fraction"];
  const values = Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1), offset = model === "Classifier A" ? 0 : .12;
    return { [x]: t, [y]: type === "roc_curve" ? Math.pow(t, .45 + offset) : type === "precision_recall_curve" ? 1 - t * (.45 + offset) : Math.max(0, Math.min(1, t + Math.sin(t * Math.PI * 2) * (.04 + offset))), threshold: 1 - t };
  });
  const area = values.slice(1).reduce((sum, row, i) => sum + (row[x] - values[i][x]) * (row[y] + values[i][y]) / 2, 0);
  return makeTable(type, numeric(x, y, "threshold"), values, { model, ...(type !== "calibration_curve" ? { summary: { auc: area } } : {}) });
}

export function confusionFixture(): MatrixObservation {
  return { id: 2, attempt_id: "story-attempt", name: "Imbalanced classification", matrix_type: "confusion_matrix", labels: ["Frequent", "Rare", "Unseen"], values: [[90, 6, 4], [3, 7, 0], [0, 0, 0]] };
}

export function importanceFixture(): TablePage {
  return makeTable("feature_importance", [categorical("feature"), ...numeric("value")], Array.from({ length: 30 }, (_, i) => ({ feature: `feature_${i + 1}${i === 0 ? "_with_a_very_long_descriptive_name_for_readability" : ""}`, value: (i % 4 === 0 ? -1 : 1) * (30 - i) / 30 })), { method: "Permutation", model: "Classifier A" });
}

export function shapFixture(): TablePage {
  const names = ["age", "income", "prior_events"];
  const values = Array.from({ length: 120 }, (_, i) => ({ sample_id: `sample-${Math.floor(i / 3)}`, feature: names[i % 3], shap_value: Math.sin(i * 1.7) * (3 - i % 3) / 4, feature_value: (i % 40) / 39 }));
  return makeTable("shap_summary", [categorical("sample_id"), categorical("feature"), ...numeric("shap_value", "feature_value")], values, { feature_names: names, mean_abs_shap: names.map(name => { const rows = values.filter(row => row.feature === name); return rows.reduce((sum, row) => sum + Math.abs(row.shap_value), 0) / rows.length; }) });
}

export function regressionFixture(): TablePage {
  const values = Array.from({ length: 80 }, (_, i) => { const actual = (i - 40) / 4, residual = Math.sin(i * 1.3) * .7; return { actual, prediction: actual - residual, residual, group: i % 2 ? "Validation" : "Training" }; });
  return makeTable("prediction_vs_actual", [...numeric("actual", "prediction", "residual"), categorical("group")], values, { residual_definition: "actual_minus_prediction", summary: { rmse: Math.sqrt(values.reduce((sum, row) => sum + row.residual ** 2, 0) / values.length) } });
}

export function projectionFixture(count = 250): TablePage {
  return makeTable("embedding_scatter", [categorical("sample_id"), ...numeric("x", "y"), categorical("label"), categorical("cluster")], Array.from({ length: count }, (_, i) => ({ sample_id: `sample-${i}`, x: Math.cos(i * 1.7) * (1 + i % 5 / 10) + (i % 2 ? 2 : -2), y: Math.sin(i * 2.3) + (i % 2 ? 1 : -1), label: i % 2 ? "dog" : "cat", cluster: i % 2 ? "B" : "A" })), { projection_method: "Synthetic deterministic clusters" });
}

export function distributionFixture(): DistributionObservation {
  const samples = [1, 2, 2, 3, 3, 4, 5, 6, 15], sorted = [...samples].sort((a, b) => a - b);
  const quantile = (q: number) => { const index = (sorted.length - 1) * q, lower = Math.floor(index); return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower); };
  const q1 = quantile(.25), q3 = quantile(.75), inliers = sorted.filter(value => value >= q1 - 1.5 * (q3 - q1) && value <= q3 + 1.5 * (q3 - q1));
  const edges = [1, 4, 7, 10, 13, 16], bins = edges.slice(0, -1).map((lower, i) => ({ lower, upper: edges[i + 1], count: samples.filter(value => value >= lower && value < edges[i + 1]).length }));
  return { id: 3, name: "Latency with outlier", group: "Validation", unit: "ms", samples, bins, density: bins.map(bin => ({ x: (bin.lower + bin.upper) / 2, density: bin.count / samples.length / (bin.upper - bin.lower) })), summary: { count: samples.length, min: sorted[0], max: sorted.at(-1)!, q1, q3, median: quantile(.5), mean: samples.reduce((a, b) => a + b, 0) / samples.length, whisker_low: inliers[0], whisker_high: inliers.at(-1)!, outliers: sorted.filter(value => !inliers.includes(value)) } };
}

export function timeSeriesFixture(anomalies = false): MetricSeries {
  const points = Array.from({ length: 120 }, (_, i) => ({ captured_at: new Date(Date.parse(timestamp) + i * 60_000).toISOString(), step: i, value: 10 + Math.sin(i / 6) + (anomalies && [30, 80].includes(i) ? 12 : 0), sample_count: 1 }));
  const values = points.map(point => point.value);
  return { name: anomalies ? "Anomaly signal" : "Latency", unit: "ms", points, last: values.at(-1)!, min: Math.min(...values), max: Math.max(...values), avg: values.reduce((a, b) => a + b, 0) / values.length, sample_count: points.length,
    metadata: { anomaly_steps: anomalies ? [30, 80] : [] } };
}
