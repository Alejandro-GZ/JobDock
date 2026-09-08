import { useState } from "react";
import type { EChartsOption, LineSeriesOption } from "echarts";
import type { EvaluationChartModel } from "@/lib/charts/evaluation";
import { EChart } from "./echart";

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
export function evaluationOption(model: EvaluationChartModel, hidden: ReadonlySet<string>): EChartsOption {
  return {
    animation: false,
    grid: { left: 60, right: 22, top: 18, bottom: 48 },
    xAxis: { type: "value", min: 0, max: 1, name: model.axes.x.title, nameLocation: "middle", nameGap: 28, axisLabel: { formatter: model.axes.x.format } },
    yAxis: { type: "value", min: 0, max: 1, name: model.axes.y.title, nameLocation: "middle", nameGap: 40, axisLabel: { formatter: model.axes.y.format } },
    tooltip: { trigger: "item", confine: true, className: "evaluation-curve-tooltip", formatter: params => {
      const item = Array.isArray(params) ? params[0] : params;
      const entry = model.series.find(series => series.id === item.seriesName);
      const point = entry?.points[item.dataIndex];
      return entry && point ? `${escape(entry.title)}<br/>${escape(model.tooltip.format(point)).replaceAll("\n", "<br/>")}` : "";
    } },
    series: [
      ...model.series.map(series => ({
        id: series.id, name: series.id, type: "line" as const, showSymbol: true, symbolSize: 6,
        data: hidden.has(series.id) ? [] : series.points.map(point => [point.x, point.y]),
        ...(series.color ? { itemStyle: { color: series.color }, lineStyle: { color: series.color, width: 2 } } : { lineStyle: { width: 2 } }),
        emphasis: { focus: "series" as const, scale: 1.6 },
      })),
      ...(model.baseline ? [{ id: "reference", name: "Reference diagonal", type: "line" as const, data: [], silent: true,
        markLine: { silent: true, symbol: "none", label: { show: false }, lineStyle: { type: "dashed" as const, opacity: 0.65 }, data: [[{ coord: [0, 0] }, { coord: [1, 1] }]] },
      } satisfies LineSeriesOption] : []),
    ],
  };
}

export function EvaluationChart({ model }: { model: EvaluationChartModel }) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  return <section aria-label={model.title} className="flex h-full min-h-0 flex-col overflow-hidden rounded-md border bg-card">
    <EChart label={model.title} option={evaluationOption(model, hidden)} style={{ height: undefined }} className="min-h-0 flex-1"/>
    <div role="group" aria-label="Curve legend and summaries" className="flex max-h-28 shrink-0 flex-wrap justify-center gap-2 overflow-auto px-3 pb-2 text-xs">
      {model.series.map((series, index) => <div key={series.id} className="flex items-center gap-1">
        <button type="button" aria-pressed={!hidden.has(series.id)} aria-label={`Show ${series.title} (${series.id.slice(6)})`}
          className="inline-flex items-center gap-1 rounded px-1 py-1 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring aria-[pressed=false]:opacity-50"
          onClick={() => setHidden(current => { const next = new Set(current); if (next.has(series.id)) next.delete(series.id); else next.add(series.id); return next; })}>
          <span className="size-2 rounded-full" style={{ background: series.color || `var(--chart-${index % 5 + 1})` }}/>{series.title}
        </button>
        {series.summary && <span>{`· ${series.summary}`}</span>}
      </div>)}
    </div>
  </section>;
}
