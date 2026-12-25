import { formatNumber } from "@/lib/format-number";
import type { TablePage } from "@/types";
import { chartAxis, chartColors, jobDockChartTheme, type ChartModel } from "./model";

export type ImportancePoint = { feature: string; value: number; method: string };
export type RegressionPoint = { x: number; y: number; group: string };
const importanceFormat = formatNumber;
const regressionFormat = (value: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(value);

export function importanceChart(table: TablePage | undefined, palette: readonly string[]) {
  const colors = chartColors(palette), unit = table?.columns.find(column => column.name === "value")?.unit ?? "";
  const points: ImportancePoint[] = table?.items.flatMap(item => typeof item.values.feature === "string" && typeof item.values.value === "number" && Number.isFinite(item.values.value)
    ? [{ feature: item.values.feature, value: item.values.value, method: String(item.values.method ?? table.metadata?.method ?? "") }] : []) ?? [];
  const model: ChartModel<ImportancePoint> = { title: "Feature importance", unit, colors, theme: jobDockChartTheme,
    series: [{ id: "importance", title: "Importance", unit, color: colors[0], points }],
    axes: { x: chartAxis("Value", unit, importanceFormat), y: chartAxis("Feature") },
    tooltip: { format: point => `${point.value} ${unit}` }, legend: { visible: false, items: [] } };
  return { ...model, total: table?.total ?? 0, method: String(table?.metadata?.method ?? points[0]?.method ?? ""), modelName: table?.metadata?.model ? String(table.metadata.model) : "" };
}

export function regressionChart(table: TablePage | undefined, options: { residual: boolean; basis: "actual" | "prediction" }, palette: readonly string[]) {
  const colors = chartColors(palette), unit = table?.columns.find(column => column.name === "actual")?.unit ?? "";
  const definition = table?.metadata?.residual_definition === "prediction_minus_actual" ? "prediction_minus_actual" : "actual_minus_prediction";
  const points: RegressionPoint[] = table?.items.flatMap(item => {
    const { actual, prediction, group } = item.values;
    if (typeof actual !== "number" || typeof prediction !== "number" || !Number.isFinite(actual) || !Number.isFinite(prediction)) return [];
    const x = options.residual ? (options.basis === "actual" ? actual : prediction) : actual;
    const y = options.residual ? (definition === "actual_minus_prediction" ? actual - prediction : prediction - actual) : prediction;
    return Number.isFinite(y) ? [{ x, y, group: typeof group === "string" ? group : "All" }] : [];
  }) ?? [];
  const groups = [...new Set(points.map(point => point.group))];
  const model: ChartModel<RegressionPoint> = { title: options.residual ? "Residual plot" : "Prediction versus actual plot", unit, colors, theme: jobDockChartTheme,
    series: groups.map((group, index) => ({ id: group, title: group, unit, color: colors[index % colors.length], points: points.filter(point => point.group === group) })),
    axes: { x: chartAxis(options.residual && options.basis === "prediction" ? "Prediction" : "Actual", unit), y: chartAxis(options.residual ? `Residual (${definition.replaceAll("_", " ")})` : "Prediction", unit) },
    tooltip: { format: point => `${point.group}: x ${regressionFormat(point.x)}${unit ? ` ${unit}` : ""}, y ${regressionFormat(point.y)}${unit ? ` ${unit}` : ""}` },
    legend: { visible: true, items: groups.map((group, index) => ({ id: group, title: group, color: colors[index % colors.length] })) } };
  // Reported scores describe the whole table, not a filtered part of it.
  const summary = table?.filtered_by?.length ? undefined : table?.metadata?.summary;
  return { ...model, points, residual: options.residual, summaries: summary && typeof summary === "object" ? Object.entries(summary).filter(([, value]) => Number.isFinite(Number(value))).map(([key, value]) => ({ title: key.toUpperCase(), value: regressionFormat(Number(value)) })) : [] };
}
