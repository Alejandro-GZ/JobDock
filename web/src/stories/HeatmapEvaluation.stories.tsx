import { useEffect, useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { HeatmapChart } from "echarts/charts";
import { VisualMapComponent } from "echarts/components";
import { use } from "@/lib/charts/echarts";

// Only this comparison draws heatmaps with ECharts, so the app does not carry them.
use([HeatmapChart, VisualMapComponent]);

import type { Meta, StoryObj } from "@storybook/react-vite";
import { HeatmapWidget } from "@/components/heatmap-widget";
import { EChart } from "@/components/charts/echart";
import type { MatrixObservation } from "@/types";

export function evaluationMatrix(size: number, scenario: string): MatrixObservation {
  const columns = scenario === "rectangular" ? Math.max(2, Math.floor(size / 2)) : size;
  return { id: 320, attempt_id: "evaluation", name: "Heatmap comparison", matrix_type: "heatmap", unit: "score",
    row_labels: Array.from({ length: size }, (_, i) => scenario === "rectangular" ? `Long row label ${i + 1}` : `Row ${i + 1}`),
    column_labels: Array.from({ length: columns }, (_, i) => scenario === "rectangular" ? `Long column label ${i + 1}` : `Column ${i + 1}`),
    values: Array.from({ length: size }, (_, r) => Array.from({ length: columns }, (_, c) => scenario === "nulls" && (r * columns + c) % 5 === 0 ? null : scenario === "correlation" ? r === c ? 1 : Math.sin(r * 1.3 + c) : ((r * columns + c) % 101) / 100)),
    resolution: { mode: "full", original_rows: size, original_columns: columns, rows: size, columns } };
}
const gradient = [{ offset: 0, color: "#ffffff" }, { offset: .15, color: "#00ff00" }, { offset: 1, color: "#0000ff" }];
const format = (v: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(v);
function candidateOption(matrix: MatrixObservation, scenario: string): EChartsOption {
  const rows = matrix.values.length, columns = matrix.values[0].length;
  const numeric = matrix.values.flat().filter((v): v is number => v != null);
  const min = scenario === "correlation" ? -1 : scenario === "manual" ? .2 : Math.min(...numeric);
  const max = scenario === "correlation" ? 1 : scenario === "manual" ? .8 : Math.max(...numeric);
  return { animation: false, grid: { left: 100, right: 12, top: 80, bottom: 50 },
    xAxis: { type: "category", position: "top", data: matrix.column_labels, splitArea: { show: false }, axisLabel: { rotate: 45, interval: Math.max(0, Math.ceil(columns / 12) - 1), fontSize: 10 } },
    yAxis: { type: "category", inverse: true, data: matrix.row_labels, splitArea: { show: false }, axisLabel: { interval: Math.max(0, Math.ceil(rows / 12) - 1), fontSize: 10 } },
    visualMap: { min, max: max === min ? min + 1 : max, orient: "horizontal", left: "center", bottom: 0, calculable: false,
      inRange: { color: scenario === "gradient" ? gradient.map(stop => stop.color) : scenario === "correlation" ? ["#2563eb", "#f8fafc", "#dc2626"] : ["#eff6ff", "#1d4ed8"] } },
    tooltip: { confine: true, className: "heatmap-candidate-tooltip", formatter: params => {
      const item = Array.isArray(params) ? params[0] : params, value = item.value as number[];
      return `Row ${value[1] + 1} × Column ${value[0] + 1}: ${format(value[2])} · score`;
    } },
    series: [{ type: "heatmap", progressive: 0, data: matrix.values.flatMap((row, r) => row.flatMap((v, c) => v == null ? [] : [[c, r, v]])),
      label: { show: rows <= 8 && columns <= 8, fontSize: 11, formatter: p => format((p.value as number[])[2]) }, itemStyle: { borderWidth: 1, borderColor: "transparent" } }],
  };
}
/** Evaluation-only prototype. No production dashboard imports this module. */
function HeatmapEvaluation() {
  const [renderer, setRenderer] = useState("current"), [size, setSize] = useState(8), [scenario, setScenario] = useState("sequential");
  const [run, setRun] = useState({ id: 0, start: 0 }), [elapsed, setElapsed] = useState(0);
  const matrix = useMemo(() => evaluationMatrix(size, scenario), [size, scenario]);
  const option = useMemo(() => candidateOption(matrix, scenario), [matrix, scenario]);
  useEffect(() => { if (!run.start) return; let second = 0; const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => setElapsed(performance.now() - run.start)); }); return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); }; }, [run]);
  return <div className="flex h-full min-h-0 flex-col gap-2">
    <div className="flex flex-wrap gap-2 text-xs">
      <label>Renderer <select aria-label="Renderer" className="bg-background" value={renderer} onChange={e => setRenderer(e.target.value)}>{["current", "svg", "canvas"].map(v => <option key={v}>{v}</option>)}</select></label>
      <label>Size <select aria-label="Size" className="bg-background" value={size} onChange={e => setSize(Number(e.target.value))}>{[8, 32, 128].map(v => <option key={v}>{v}</option>)}</select></label>
      <label>Scenario <select aria-label="Scenario" className="bg-background" value={scenario} onChange={e => setScenario(e.target.value)}>{["sequential", "correlation", "nulls", "manual", "gradient", "rectangular"].map(v => <option key={v}>{v}</option>)}</select></label>
      <button className="rounded border px-2" onClick={() => { setElapsed(0); setRun({ id: run.id + 1, start: performance.now() }); }}>Measure mount</button>
      <output aria-label="Mount milliseconds" data-run={elapsed ? run.id : -1}>{elapsed.toFixed(1)}</output>
    </div>
    <div data-heatmap-comparison className="min-h-0 flex-1 overflow-auto" key={`${renderer}-${size}-${scenario}-${run.id}`}>
      {renderer === "current" ? <HeatmapWidget matrix={matrix} correlation={scenario === "correlation"} appearance={scenario === "gradient" ? { schema_version: 1, gradient } : scenario === "manual" ? { schema_version: 1, heatmap_scale: "manual", heatmap_min: .2, heatmap_max: .8 } : undefined}/> :
        <div className="flex h-full min-h-0 flex-col rounded border bg-card"><div className="px-2 text-xs">{matrix.name} · {matrix.values.length}×{matrix.values[0].length} · score · Full resolution</div><div className="min-h-0 flex-1 overflow-auto"><EChart label="ECharts heatmap candidate" renderer={renderer as "svg" | "canvas"} option={option} style={{ height: `max(100%, ${size * 18 + 130}px)`, minWidth: matrix.values[0].length * 18 + 112 }}/></div></div>}
    </div>
  </div>;
}
const meta = { title: "Evaluation/HeatmapComparison", component: HeatmapEvaluation, excludeStories: ["evaluationMatrix"], parameters: { widget: true } } satisfies Meta<typeof HeatmapEvaluation>;
export default meta;
export const Comparison: StoryObj<typeof meta> = {};
