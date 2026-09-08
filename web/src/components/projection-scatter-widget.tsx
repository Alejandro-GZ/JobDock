import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import type { DashboardWidget } from "@/lib/dashboard-widgets";
import { formatAxisValue } from "@/lib/chart-geometry";
import { loadProjection, projectionModel } from "@/lib/charts/projection";
import { projectionOption } from "@/lib/charts/projection-option";
import { EChart } from "./charts/echart";

const defaultColors = ["#2563eb", "#dc2626", "#16a34a", "#9333ea", "#ea580c", "#0891b2", "#ca8a04", "#db2777"];
export function ProjectionScatterWidget({ jobID, attemptID, widget, colors = defaultColors, onUpdate }: { jobID: string; attemptID: string; widget: DashboardWidget; colors?: readonly string[]; onUpdate: (widget: DashboardWidget) => void }) {
  const [selected, setSelected] = useState(0), [view, setView] = useState({ percent: 100 });
  const source = widget.sources.find(item => item.kind === "table");
  const query = useQuery({ queryKey: ["job-table", jobID, attemptID, source?.name, "projection", 20000], queryFn: ({ signal }) => loadProjection(params => api.table(jobID, attemptID, source!.name, params), signal), enabled: !!source, staleTime: 10_000, retry: false });
  const colorBy = widget.projection_color_by ?? (widget.type === "cluster_scatter" ? "cluster" : "label");
  const model = useMemo(() => projectionModel(query.data, colorBy, colors), [query.data, colorBy, colors]);
  const option = useMemo(() => projectionOption(model, view.percent), [model, view]);
  const label = widget.type === "cluster_scatter" ? "Cluster" : "Embedding";
  if (query.isLoading) return <div role="status" aria-label="Loading chart" className="h-full animate-pulse rounded-md border bg-muted/20"/>;
  if (query.isError) return <div role="alert" className="grid h-full place-items-center rounded-md border text-xs">Chart data could not be loaded.</div>;
  if (!model.points.length) return <div role="status" className="grid h-full place-items-center rounded-md border text-xs text-muted-foreground">No projected points.</div>;
  const point = model.points[Math.min(selected, model.points.length - 1)];
  const next = colorBy === "label" ? "cluster" : colorBy === "cluster" ? "color" : "label";
  return <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-md border bg-card" aria-label={`${label} scatter`}>
    <div className="flex flex-wrap items-center justify-between gap-1 px-2 pt-1 text-[10px]">
      <span className="text-muted-foreground">{String(query.data?.metadata?.method ?? query.data?.metadata?.projection_method ?? "projection")} · {model.points.length}/{query.data?.total} points{model.points.length < (query.data?.total ?? 0) ? " (sampled)" : ""}</span>
      <div className="flex flex-wrap gap-1">
        <Button variant="ghost" size="sm" onClick={() => onUpdate({ ...widget, projection_color_by: next })}>Color: {colorBy}</Button>
        <Button variant="ghost" size="sm" aria-label="Zoom in" onClick={() => setView({ percent: Math.max(1, view.percent / 2) })}>+</Button>
        <Button variant="ghost" size="sm" aria-label="Reset view" onClick={() => setView({ percent: 100 })}>Reset view</Button>
      </div>
    </div>
    <div className="relative min-h-0 flex-1" style={{ containerType: "size" }}>
      <EChart renderer="canvas" label={`${label} scatter with ${model.points.length} points`} option={option}
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        style={{ width: "min(100cqw, 100cqh)", height: "min(100cqw, 100cqh)" }}
        onClick={event => { const value = event.value; if (Array.isArray(value) && typeof value[3] === "number") setSelected(value[3]); }}/>
    </div>
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 pb-1 text-[10px]">
      <label className="flex items-center gap-1">Inspect point <input aria-label="Inspect point" type="number" min={1} max={model.points.length} value={Math.min(selected + 1, model.points.length)} className="w-16 rounded border bg-background px-1" onChange={event => setSelected(Math.max(0, Math.min(model.points.length - 1, Number(event.target.value) - 1)))}/></label>
      <output className="min-w-0 break-all" aria-live="polite">{point.id} · {formatAxisValue(point.x)}, {formatAxisValue(point.y)}{point.z == null ? "" : `, ${formatAxisValue(point.z)}`} · {point.label ?? "Unassigned"} · {point.cluster ?? "Unassigned"}</output>
      <span className="text-muted-foreground">Scroll to zoom · drag to pan</span>
    </div>
  </section>;
}
