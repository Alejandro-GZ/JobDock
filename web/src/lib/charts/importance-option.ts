import type { EChartsOption } from "echarts";
import type { importanceChart } from "./adapters";

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
export function importanceOption(model: ReturnType<typeof importanceChart>, width: number, selected?: ReadonlySet<string>): EChartsOption {
  const items = model.series[0].points;
  const labelWidth = Math.max(70, Math.min(220, width * 0.28));
  return {
    animation: false,
    grid: { left: labelWidth + 12, right: 60, top: 12, bottom: 42 },
    xAxis: { type: "value", name: model.unit ? `Value (${model.unit})` : "Value", nameLocation: "middle", nameGap: 26, boundaryGap: [0.2, 0.2], axisLabel: { formatter: model.axes.x.format } },
    yAxis: { type: "category", inverse: true, data: items.map((_, index) => String(index)), axisLabel: { width: labelWidth, overflow: "truncate", interval: 0, formatter: value => items[Number(value)]?.feature ?? "" }, axisTick: { show: false }, axisLine: { show: false } },
    tooltip: { trigger: "item", confine: true, className: "importance-tooltip", formatter: params => {
      const item = items[(Array.isArray(params) ? params[0] : params).dataIndex];
      return item ? `<div style="max-width:240px;white-space:normal;overflow-wrap:anywhere">${escape(item.feature)}<br/>${escape(model.tooltip.format(item))}${item.method ? `<br/>${escape(item.method)}` : ""}</div>` : "";
    } },
    series: [{ type: "bar", name: "Importance", barMaxWidth: 24,
      data: items.map(item => ({ value: item.value, itemStyle: { color: model.colors[(item.value < 0 ? 2 : 0) % model.colors.length], opacity: selected?.size && !selected.has(item.feature) ? .25 : 1 }, label: { position: item.value < 0 ? "left" : "right" } })),
      label: { show: true, formatter: params => model.axes.x.format(items[params.dataIndex].value), fontSize: 10 },
      emphasis: { focus: "self" },
    }],
  };
}
