import type { DashboardWidgetAppearance } from "@/lib/dashboard-widgets";
import type { DistributionObservation } from "@/types";
import { formatAxisValue } from "@/lib/chart-geometry";
import { distributionModel, type DistributionType } from "@/lib/charts/distribution";
import { distributionOption } from "@/lib/charts/distribution-option";
import { EChart } from "./charts/echart";

const defaultColors = ["#2563eb", "#16a34a", "#dc2626", "#9333ea", "#ea580c", "#0891b2"];
export function DistributionWidget({ type, title, items, appearance, colors = defaultColors }: { type: DistributionType; title?: string; items: DistributionObservation[]; appearance?: DashboardWidgetAppearance; colors?: readonly string[] }) {
  const model = distributionModel(type, items, colors, appearance);
  const scores = items.flatMap(item => Object.entries(item.scores ?? {}).map(([name, value]) => `${name} ${formatAxisValue(value)}`));
  if (!model.series.length) return <div role="status" className="grid h-full place-items-center rounded-md border text-xs text-muted-foreground">No compatible distribution data.</div>;
  return <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-md border bg-card" aria-label={`${type} distribution`}>
    {(title || scores.length > 0) && <div className="flex flex-wrap justify-between gap-1 px-3 pt-2 text-xs">{title && <h3 className="font-medium">{title}</h3>}{scores.length > 0 && <span className="text-muted-foreground">{scores.join(" · ")}</span>}</div>}
    <EChart label={`${type} distribution with ${model.series.length} series`} option={distributionOption(model)} className="min-h-0 flex-1" style={{ height: undefined }}/>
    <ul className="sr-only" aria-label="Distribution summaries">{model.series.map(item => <li key={item.key}>{item.label}: count {item.summary.count}, median {item.summary.median} {item.unit}, whiskers {item.summary.whisker_low}–{item.summary.whisker_high}, outliers {item.summary.outliers.join(", ")}</li>)}</ul>
  </section>;
}
