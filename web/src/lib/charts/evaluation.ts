import type { TablePage } from "@/types";
import { chartAxis, jobDockChartTheme, type ChartModel } from "./model";

export type CurveType = "roc_curve" | "precision_recall_curve" | "calibration_curve";
export type CurvePoint = { x: number; y: number; threshold?: number };
export function curveDefinition(type: CurveType) {
  return type === "roc_curve" ? { label: "ROC curve", x: "fpr", y: "tpr", xLabel: "False-positive rate", yLabel: "True-positive rate" }
    : type === "precision_recall_curve" ? { label: "Precision–Recall curve", x: "recall", y: "precision", xLabel: "Recall", yLabel: "Precision" }
    : { label: "Calibration curve", x: "predicted_probability", y: "observed_fraction", xLabel: "Predicted probability", yLabel: "Observed fraction" };
}

/** Preserve server order (including repeated x values), source identity and summaries. */
export function evaluationChart(type: CurveType, sources: Array<{ name: string; table: TablePage }>, palette: readonly string[], overrides: Record<string, { color?: string }> = {}) {
  const definition = curveDefinition(type);
  const series = sources.map(({ name, table }, index) => ({
    id: `table:${name}`, title: String(table.metadata?.model ?? table.name), unit: "",
    color: overrides[`table:${name}`]?.color ?? palette[index % palette.length] ?? "",
    points: table.items.flatMap(item => {
      const x = item.values[definition.x], y = item.values[definition.y], threshold = item.values.threshold;
      if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return [];
      return [{ x, y, ...(typeof threshold === "number" && Number.isFinite(threshold) ? { threshold } : {}) }];
    }),
    summary: table.metadata?.summary && typeof table.metadata.summary === "object"
      ? Object.entries(table.metadata.summary).map(([key, value]) => `${key} ${typeof value === "number" && Number.isFinite(value) ? value.toFixed(3) : typeof value === "object" ? JSON.stringify(value) : String(value)}`).join(" · ") : "",
  }));
  const model: ChartModel<CurvePoint> = {
    title: definition.label, unit: "", colors: palette, theme: jobDockChartTheme, series,
    axes: { x: chartAxis(definition.xLabel), y: chartAxis(definition.yLabel) },
    tooltip: { format: point => `${definition.xLabel}: ${point.x.toFixed(3)}\n${definition.yLabel}: ${point.y.toFixed(3)}${point.threshold == null ? "" : `\nThreshold: ${point.threshold}`}` },
    legend: { visible: true, items: series.map(series => ({ id: series.id, title: series.title, color: series.color })) },
  };
  return { ...model, series, baseline: type !== "precision_recall_curve" };
}
export type EvaluationChartModel = ReturnType<typeof evaluationChart>;
