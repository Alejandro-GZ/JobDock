import { useMemo } from "react";
import type { regressionChart } from "@/lib/charts/adapters";
import { regressionOption } from "@/lib/charts/regression-option";
import { EChart } from "./echart";

export function RegressionChart({ model }: { model: ReturnType<typeof regressionChart> }) {
  const option = useMemo(() => regressionOption(model), [model]);
  return <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-md border bg-card" aria-label={model.title}>
    {model.summaries.length > 0 && <div className="flex flex-wrap gap-x-2 px-2 pt-1 text-[10px] text-muted-foreground">{model.summaries.map(item => <span key={item.title}>{item.title} {item.value}</span>)}</div>}
    <div className="relative min-h-0 flex-1" style={{ containerType: "size" }}>
      <EChart label={`${model.residual ? "Residual" : "Prediction versus actual"} scatter with ${model.points.length} points`} option={option}
        className={model.residual ? "h-full" : "absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"}
        style={model.residual ? { height: "100%" } : { width: "min(100cqw, 100cqh)", height: "min(100cqw, 100cqh)" }}/>
    </div>
    <ul className="sr-only" aria-label="Regression observations">{model.points.map((point, index) => <li key={index}>{model.tooltip.format(point)}</li>)}</ul>
  </section>;
}
