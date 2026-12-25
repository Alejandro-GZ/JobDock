import type { EChartsOption } from "echarts";
import { formatNumber } from "@/lib/format-number";
import type { ProjectionModel } from "./projection";
const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
export function projectionOption(model: ProjectionModel, percent = 100, matches?: ReadonlySet<number>): EChartsOption {
  return {
    animation: false,
    grid: { left: 64, right: 16, top: 16, bottom: 64 },
    xAxis: { type: "value", min: model.xDomain[0], max: model.xDomain[1], name: "Projection X", nameLocation: "middle", nameGap: 26, axisLabel: { formatter: formatNumber, hideOverlap: true } },
    yAxis: { type: "value", min: model.yDomain[0], max: model.yDomain[1], name: "Projection Y", nameLocation: "middle", nameGap: 42, axisLabel: { formatter: formatNumber, hideOverlap: true } },
    dataZoom: [{ type: "inside", xAxisIndex: [0], yAxisIndex: [0], start: (100 - percent) / 2, end: (100 + percent) / 2, filterMode: "filter", throttle: 30 }],
    legend: { type: "scroll", bottom: 0, textStyle: { fontSize: 10 } },
    tooltip: { trigger: "item", confine: true, className: "projection-tooltip", formatter: params => {
      const item = Array.isArray(params) ? params[0] : params;
      const point = model.points[Number((item.value as number[])[3])];
      if (!point) return "";
      const lines = [point.id, `X: ${formatNumber(point.x)}`, `Y: ${formatNumber(point.y)}`];
      if (point.z != null) lines.push(`Z: ${formatNumber(point.z)}`);
      if (point.label != null) lines.push(`Label: ${point.label}`);
      if (point.cluster != null) lines.push(`Cluster: ${point.cluster}`);
      if (point.color != null) lines.push(`Color: ${point.color}`);
      return `<div style="max-width:220px;white-space:normal;overflow-wrap:anywhere">${lines.map(escape).join("<br/>")}</div>`;
    } },
    series: model.groups.map(group => ({ name: group.name, type: "scatter", data: matches ? group.data.map(value => ({ value, itemStyle: { opacity: matches.has(model.points[value[3]].cursor) ? .85 : .06 } })) : group.data, encode: { x: 0, y: 1 },
      symbolSize: value => value[2], progressive: 2000, progressiveThreshold: 3000, progressiveChunkMode: "mod", large: false,
      itemStyle: { color: group.color, opacity: .72 }, emphasis: { scale: 1.5 }, selectedMode: "single", select: { itemStyle: { borderWidth: 2 } } })),
  };
}
