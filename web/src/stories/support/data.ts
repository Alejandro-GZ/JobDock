import type { DistributionObservation, Job, MatrixObservation, ProgressState, TablePage } from "@/types";
import type { DashboardWidget, DashboardWidgetType } from "@/lib/dashboard-widgets";

// Small representative examples for point 2. The exhaustive fixture matrix is point 3.
export const timestamp = "2026-09-05T10:00:00Z";
export const matrix: MatrixObservation = { id: 1, attempt_id: "story-attempt", name: "Classification", labels: ["cat", "dog", "bird"], row_labels: ["cat", "dog", "bird"], column_labels: ["cat", "dog", "bird"], values: [[42, 3, 1], [2, 38, 4], [0, 2, 46]] };
export const distribution: DistributionObservation = { id: 1, name: "latency", group: "Training", unit: "ms", samples: [1, 2, 2, 3, 3, 4, 5, 6], bins: [{ lower: 1, upper: 2, count: 1 }, { lower: 2, upper: 3, count: 2 }, { lower: 3, upper: 4, count: 2 }, { lower: 4, upper: 5, count: 1 }, { lower: 5, upper: 6, count: 2 }], density: [{ x: 1, density: .1 }, { x: 2, density: .4 }, { x: 3, density: .6 }, { x: 4, density: .4 }, { x: 6, density: .1 }], summary: { count: 8, min: 1, q1: 2, median: 3, q3: 4.5, max: 6, mean: 3.25, whisker_low: 1, whisker_high: 6, outliers: [] } };
export const progress: ProgressState = { attempt_id: "story-attempt", global_progress: .62, current: { milestone: "Training", value: .7 }, milestones: [{ name: "Prepare" }, { name: "Training" }, { name: "Evaluate" }], reached: ["Prepare"] };
export const jobs: Job[] = ["RUNNING", "QUEUED", "SUCCEEDED", "FAILED"].map((status, index) => ({ id: `story-job-${index}`, owner_id: "story-user", spec: { name: ["Training classifier", "Evaluate checkpoint", "Prepare dataset", "Export model"][index], image: "python:3.13", command: ["python", "train.py"], environment: {}, secret_refs: [], resources: { cpu_millis: 2000, memory_bytes: 2 * 1024 ** 3, gpu: { count: 0, min_vram_bytes: 0 } }, labels: {}, node_selector: {} }, status, desired_status: status, observed_status: status, created_at: timestamp, version: 1 }));

export function widget(type: DashboardWidgetType, source = type): DashboardWidget {
  return { id: `story-${type}`, type, title: type.replaceAll("_", " "), size: { columns: 12, rows: 6 }, position: { x: 0, y: 0 }, sources: [{ kind: "table", name: source }] };
}

function table(name: string, values: Record<string, string | number>[], metadata: TablePage["metadata"] = {}): TablePage {
  return { attempt_id: "story-attempt", name, subtype: name, metadata, columns: Object.entries(values[0]).map(([name, value]) => ({ name, type: typeof value === "number" ? "number" : "string" })), items: values.map((values, index) => ({ cursor: index + 1, timestamp, values })), total: values.length };
}
const curve = Array.from({ length: 21 }, (_, i) => ({ fpr: i / 20, tpr: Math.sqrt(i / 20), recall: i / 20, precision: 1 - i / 40, predicted_probability: i / 20, observed_fraction: Math.min(1, i / 20 + .03), threshold: 1 - i / 20 }));
export const tables: Record<string, TablePage> = {
  data_grid: table("data_grid", Array.from({ length: 24 }, (_, i) => ({ label: i % 2 ? "dog" : "cat", score: Number((.5 + i / 50).toFixed(2)), sample: `sample-${i + 1}` }))),
  roc_curve: table("roc_curve", curve, { model: "Classifier", summary: { auc: .83 } }),
  precision_recall_curve: table("precision_recall_curve", curve),
  calibration_curve: table("calibration_curve", curve),
  feature_importance: table("feature_importance", [{ feature: "age", value: .42 }, { feature: "income", value: .31 }, { feature: "prior_events", value: -.18 }], { method: "Permutation importance" }),
  embedding_scatter: table("embedding_scatter", Array.from({ length: 60 }, (_, i) => ({ sample_id: `sample-${i}`, x: Math.cos(i * 1.7) + (i % 2 ? 2 : -2), y: Math.sin(i * 2.3) + (i % 2 ? 1 : -1), label: i % 2 ? "dog" : "cat", cluster: i % 2 ? "B" : "A" }))),
  prediction_vs_actual: table("prediction_vs_actual", Array.from({ length: 30 }, (_, i) => ({ actual: i / 3, prediction: i / 3 + Math.sin(i) * .5, group: i % 2 ? "Validation" : "Training" })), { summary: { rmse: .35 } }),
  shap_summary: table("shap_summary", Array.from({ length: 60 }, (_, i) => ({ sample_id: `sample-${i}`, feature: ["age", "income", "prior_events"][i % 3], shap_value: Math.sin(i * 1.7) * (3 - i % 3) / 4, feature_value: i / 60 }))),
  pie_chart: table("pie_chart", [{ category: "Training", value: 45 }, { category: "Validation", value: 30 }, { category: "Test", value: 25 }]),
};
