import type { EChartsOption, SeriesOption } from "echarts";
import type { regressionChart } from "./adapters";
export type RegressionModel = ReturnType<typeof regressionChart>;
const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
function extent(values: number[]): [number, number] {
  const min = Math.min(...values), max = Math.max(...values);
  const padding = Math.max((max - min) * .08, Math.abs(max) * .01, 1e-9);
  return [min - padding, max + padding];
}
export function regressionDomains(model: RegressionModel) {
  const common = extent(model.points.flatMap(point => [point.x, point.y]).concat(0));
  return { x: model.residual ? extent(model.points.map(point => point.x).concat(model.points.length ? [] : [0])) : common,
    y: model.residual ? extent(model.points.map(point => point.y).concat(0)) : common };
}
/** Observation layers can be combined with either diagnostic reference layer. */
export function regressionScatterLayers(model: RegressionModel, selected?: ReadonlySet<string>): SeriesOption[] {
  return model.series.map((series, index) => ({ id: `regression-${index}`, name: series.title, type: "scatter", symbolSize: 8,
    data: series.points.map(point => [point.x, point.y]), itemStyle: { color: series.color.startsWith("var(") ? undefined : series.color, opacity: selected?.size && !selected.has(series.title) ? .15 : .78 },
    emphasis: { focus: "series" } }));
}
/** A separate silent layer keeps the baseline visible when groups are hidden. */
export function regressionReferenceLayer(model: RegressionModel): SeriesOption {
  const { x } = regressionDomains(model);
  return { id: "regression-reference", type: "scatter", data: [], silent: true, tooltip: { show: false },
    markLine: { silent: true, symbol: "none", label: { show: false }, lineStyle: { type: "dashed", opacity: .65 },
      data: model.residual ? [{ yAxis: 0 }] : [[{ coord: [x[0], x[0]] }, { coord: [x[1], x[1]] }]] } };
}
export function regressionOption(model: RegressionModel, selected?: ReadonlySet<string>): EChartsOption {
  const domains = regressionDomains(model);
  const axisTitle = (axis: "x" | "y") => `${model.axes[axis].title}${model.unit ? ` (${model.unit})` : ""}`;
  return { animation: false, grid: { left: 64, right: 16, top: 16, bottom: 64 },
    xAxis: { type: "value", min: domains.x[0], max: domains.x[1], name: axisTitle("x"), nameLocation: "middle", nameGap: 26, axisLabel: { formatter: model.axes.x.format, hideOverlap: true } },
    yAxis: { type: "value", min: domains.y[0], max: domains.y[1], name: axisTitle("y"), nameLocation: "middle", nameGap: 44, axisLabel: { formatter: model.axes.y.format, hideOverlap: true } },
    legend: { show: model.legend.visible, type: "scroll", bottom: 0, data: model.series.map(series => series.title), textStyle: { fontSize: 11 } },
    tooltip: { trigger: "item", confine: true, className: "regression-tooltip", formatter: params => {
      const item = Array.isArray(params) ? params[0] : params;
      const point = model.series[item.seriesIndex ?? -1]?.points[item.dataIndex];
      return point ? `<div style="max-width:240px;white-space:normal;overflow-wrap:anywhere">${escape(model.tooltip.format(point))}</div>` : "";
    } },
    series: [...regressionScatterLayers(model, selected), regressionReferenceLayer(model)],
  };
}
