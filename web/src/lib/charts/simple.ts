import type { ChartModel } from "./model";

/** Numeric x coordinates (including epoch milliseconds); null y creates a gap. */
export type SimplePoint = { x: number; y: number | null };
export type SimpleChartModel = ChartModel<SimplePoint>;
export function prepareSimpleChart(model: SimpleChartModel) {
  const series = model.series.map((series, index) => ({ ...series, key: `s${index}`,
    color: series.color || model.colors[index % model.colors.length] || `var(--chart-${index % 5 + 1})`,
    points: series.points.filter(point => Number.isFinite(point.x)).map(point => ({ x: point.x, y: point.y !== null && Number.isFinite(point.y) ? point.y : null })).sort((a,b) => a.x-b.x),
  }));
  const xs = [...new Set(series.flatMap(series => series.points.map(point => point.x)))].sort((a,b) => a-b);
  const maps = series.map(series => new Map(series.points.map(point => [point.x, point.y])));
  const rows = xs.map(x => Object.fromEntries([["x", x], ...series.map((series,index) => [series.key, maps[index].get(x) ?? null])]) as Record<string, number | null>);
  const units = new Set(series.filter(series => series.points.some(point => point.y !== null)).map(series => series.unit || model.unit));
  return { series, rows, mixedUnits: units.size > 1, empty: !series.some(series => series.points.some(point => point.y !== null)) };
}
