import type { DistributionObservation } from "@/types";
import type { DashboardWidgetAppearance } from "@/lib/dashboard-widgets";

export type DistributionType = "histogram" | "boxplot" | "violin";
export function distributionModel(type: DistributionType, items: DistributionObservation[], colors: readonly string[], appearance?: DashboardWidgetAppearance) {
  const series = items.map((item, index) => ({
    ...item, key: `distribution-${index}`, label: item.group === "default" ? item.name : `${item.name} · ${item.group}`,
    color: appearance?.series?.[`distribution:${item.name}`]?.color ?? colors[index % colors.length],
    bins: item.bins.filter(bin => [bin.lower, bin.upper, bin.count].every(Number.isFinite) && bin.upper > bin.lower && bin.count >= 0),
    density: item.density.filter(point => Number.isFinite(point.x) && Number.isFinite(point.density) && point.density >= 0).map(point => ({ ...point })).sort((a, b) => a.x - b.x),
  })).filter(item => type === "histogram" ? item.bins.length > 0 : type === "violin" ? item.density.length > 1 :
    [item.summary.whisker_low, item.summary.q1, item.summary.median, item.summary.q3, item.summary.whisker_high].every((value, index, values) => Number.isFinite(value) && (index === 0 || value >= values[index - 1])));
  const values = series.flatMap(item => type === "histogram" ? item.bins.flatMap(bin => [bin.lower, bin.upper]) : type === "violin" ? item.density.map(point => point.x) :
    [item.summary.whisker_low, item.summary.whisker_high, ...item.summary.outliers.filter(Number.isFinite)]);
  values.push(...series.flatMap(item => [item.summary.min, item.summary.max].filter(Number.isFinite)));
  return { type, series, min: values.length ? Math.min(...values) : 0, max: values.length ? Math.max(...values) : 1,
    unit: series.length && series.every(item => item.unit === series[0].unit) ? series[0].unit : undefined };
}
export type DistributionModel = ReturnType<typeof distributionModel>;
