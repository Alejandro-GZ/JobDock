import type { CustomSeriesRenderItem, EChartsOption, SeriesOption } from "echarts";
import { color as echartsColor } from "echarts";
import { formatAxisValue } from "@/lib/chart-geometry";
import type { DistributionModel } from "./distribution";

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
export const histogramItem: CustomSeriesRenderItem = (_, api) => {
  const lower = api.coord([api.value(0), 0]), upper = api.coord([api.value(1), api.value(2)]);
  return { type: "rect", shape: { x: lower[0], y: upper[1], width: upper[0] - lower[0], height: lower[1] - upper[1] }, style: { fill: api.visual("color"), opacity: 0.72 } };
};

export function distributionOption(model: DistributionModel): EChartsOption {
  const { type, series } = model;
  const chartSeries: SeriesOption[] = series.flatMap((item, lane): SeriesOption[] => {
    const base = { name: item.key, itemStyle: item.color ? { color: item.color, borderColor: item.color } : undefined };
    if (type === "histogram") return [{ ...base, type: "custom", clip: true, renderItem: histogramItem, encode: { x: [0, 1], y: 2 }, data: item.bins.map(bin => [bin.lower, bin.upper, bin.count]) }];
    if (type === "boxplot") {
      const s = item.summary;
      return [
        { ...base, yAxisIndex: lane, itemStyle: { color: item.color ? echartsColor.modifyAlpha(item.color, 0.22) : "transparent", borderColor: item.color }, id: `${item.key}-box`, type: "boxplot", layout: "horizontal", boxWidth: [6, 28], encode: { x: [1, 2, 3, 4, 5], y: 0 }, data: [[lane, s.whisker_low, s.q1, s.median, s.q3, s.whisker_high]] },
        { ...base, yAxisIndex: lane, id: `${item.key}-outliers`, type: "scatter", symbolSize: 6, data: s.outliers.filter(Number.isFinite).map(value => [value, lane]) },
      ];
    }
    const peak = Math.max(1e-12, ...item.density.map(point => point.density));
    const renderItem: CustomSeriesRenderItem = (_, api) => {
      const half = Math.min(24, Math.abs((api.size!([0, 1]) as number[])[1]) * 0.38);
      const upper = item.density.map(point => { const center = api.coord([point.x, lane]); return [center[0], center[1] - point.density / peak * half]; });
      const lower = [...item.density].reverse().map(point => { const center = api.coord([point.x, lane]); return [center[0], center[1] + point.density / peak * half]; });
      return { type: "polygon", shape: { points: [...upper, ...lower] }, style: { fill: api.visual("color"), stroke: api.visual("color"), fillOpacity: 0.3 } };
    };
    return [{ ...base, type: "custom", clip: true, renderItem, encode: { x: [0, 1], y: 2 }, data: [[item.density[0].x, item.density.at(-1)!.x, lane]] }];
  });
  const categoryAxis = { type: "category" as const, inverse: true, data: series.map((_, index) => String(index)), axisLabel: { width: 80, overflow: "truncate" as const, interval: 0, formatter: (value: string) => { const item = series[Number(value)]; return item ? item.group === "default" ? item.name : item.group : ""; } }, splitLine: { show: false } };
  return {
    animation: false, grid: { left: type === "histogram" ? 55 : 100, right: 20, top: 15, bottom: 75 },
    xAxis: { type: "value", min: model.min === model.max ? undefined : model.min, max: model.min === model.max ? undefined : model.max, name: model.unit ? `Value (${model.unit})` : "Value", nameLocation: "middle", nameGap: 28, axisLabel: { formatter: formatAxisValue } },
    // One aligned axis per box series avoids ECharts' within-category dodge offset.
    yAxis: type === "histogram" ? { type: "value", min: 0, name: "Count", nameLocation: "middle", nameGap: 35 } :
      type === "boxplot" ? series.map((_, index) => ({ ...categoryAxis, show: index === 0 })) : categoryAxis,
    legend: { type: "scroll", bottom: 4, data: series.map(item => item.key), formatter: key => series.find(item => item.key === key)?.label ?? key, textStyle: { fontSize: 11 } },
    tooltip: { trigger: "item", confine: true, className: "distribution-tooltip", formatter: params => {
      const point = Array.isArray(params) ? params[0] : params;
      const item = series.find(item => item.key === point.seriesName);
      if (!item) return "";
      const unit = item.unit ? ` ${item.unit}` : "";
      let lines = [item.label];
      if (type === "histogram") { const bin = item.bins[point.dataIndex]; if (bin) lines.push(`Interval: ${formatAxisValue(bin.lower)}–${formatAxisValue(bin.upper)}${unit}`, `Count: ${bin.count}`); }
      else if (point.seriesType === "scatter") lines.push(`Outlier: ${formatAxisValue(Number((point.value as number[])[0]))}${unit}`);
      else { const s = item.summary; lines.push(`Count: ${s.count}`, `Q1: ${formatAxisValue(s.q1)}${unit}`, `Median: ${formatAxisValue(s.median)}${unit}`, `Q3: ${formatAxisValue(s.q3)}${unit}`, `Whiskers: ${formatAxisValue(s.whisker_low)}–${formatAxisValue(s.whisker_high)}${unit}`); if (type === "violin") lines.push("Reported density; width normalized per series"); }
      return `<div style="max-width:240px;white-space:normal;overflow-wrap:anywhere">${lines.map(escape).join("<br/>")}</div>`;
    } },
    series: chartSeries,
  };
}
