import { useCallback, useState } from "react";
import { Area, AreaChart as RechartsArea, Bar, BarChart as RechartsBar, CartesianGrid, Line, LineChart as RechartsLine, Scatter, ScatterChart as RechartsScatter, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { ChartState } from "./chart-state";
import type { ChartResult } from "@/lib/charts/model";
import { prepareSimpleChart, type SimpleChartModel } from "@/lib/charts/simple";

export type SimpleChartProps = { result: ChartResult<SimpleChartModel>; height?: number };
type Kind = "line" | "area" | "bar" | "scatter";
export function LineChart(props: SimpleChartProps) { return <SimpleChart {...props} kind="line"/>; }
export function AreaChart(props: SimpleChartProps) { return <SimpleChart {...props} kind="area"/>; }
export function BarChart(props: SimpleChartProps) { return <SimpleChart {...props} kind="bar"/>; }
export function ScatterChart(props: SimpleChartProps) { return <SimpleChart {...props} kind="scatter"/>; }

function SimpleChart({ result, height = 320, kind }: SimpleChartProps & { kind: Kind }) {
  return <div style={{ height }} className="min-w-0"><ChartState result={result}>{model => <SimpleChartView model={model} kind={kind}/>}</ChartState></div>;
}

function SimpleChartView({ model, kind }: { model: SimpleChartModel; kind: Kind }) {
  const [tooltipEnabled, setTooltipEnabled] = useState(true);
  const handleResize = useCallback(() => setTooltipEnabled(false), []);
  const { series, rows, mixedUnits, empty } = prepareSimpleChart(model);
  if (mixedUnits) return <div role="alert" className="grid h-full place-items-center text-sm text-muted-foreground">Compatible units required</div>;
  if (empty) return <div role="status" className="grid h-full place-items-center text-sm text-muted-foreground">No compatible samples available</div>;
  const config = Object.fromEntries(series.map(series => [series.key, { label: series.title, color: series.color }]));
  const Engine = { line: RechartsLine, area: RechartsArea, bar: RechartsBar, scatter: RechartsScatter }[kind];
  const yUnit = model.axes.y.unit || model.unit || series[0]?.unit;
  const axisTitle = (title: string, unit: string) => unit ? `${title} (${unit})` : title;
  return <section onPointerMove={() => setTooltipEnabled(true)} onKeyDown={() => setTooltipEnabled(true)} aria-label={model.title} className="flex h-full min-w-0 flex-col rounded-md border bg-card p-3">
    <h3 className="mb-2 truncate text-sm font-medium" title={model.title}>{model.title}</h3>
    <ChartContainer onResize={handleResize} config={config} className="min-h-0 w-full flex-1 aspect-auto [&_.recharts-surface:focus-visible]:outline-2 [&_.recharts-surface:focus-visible]:outline-ring">
      <Engine data={kind === "scatter" ? undefined : rows} accessibilityLayer title={model.title} margin={{top:8,right:16,bottom:24,left:8}}>
        <CartesianGrid vertical={false} stroke={model.theme.border}/>
        <XAxis dataKey="x" type={kind === "bar" ? "category" : "number"} domain={kind === "bar" ? undefined : ["dataMin", "dataMax"]} tickLine={false} axisLine={false} tickFormatter={model.axes.x.format}
          label={{value:axisTitle(model.axes.x.title, model.axes.x.unit),position:"bottom",offset:4,fill:model.theme.muted,fontSize:11}}/>
        <YAxis dataKey={kind === "scatter" ? "y" : undefined} type="number" tickLine={false} axisLine={false} tickFormatter={model.axes.y.format} width={62}
          label={{value:axisTitle(model.axes.y.title,yUnit),angle:-90,position:"insideLeft",fill:model.theme.muted,fontSize:11}}/>
        <ChartTooltip active={tooltipEnabled ? undefined : false} isAnimationActive={false} cursor={kind === "scatter" ? {stroke:model.theme.border} : undefined} content={props => <ChartTooltipContent active={props.active} label={props.label}
          payload={kind === "scatter" ? props.payload?.filter(item => item.dataKey === "y") : props.payload}
          labelFormatter={(_, payload) => model.axes.x.format(Number(payload[0]?.payload?.x ?? 0))}
          formatter={(value, name, item) => {
            const entry = series.find(series => series.key === item.dataKey || series.key === item.payload?._series || series.title === name);
            const point = {x:Number(item.payload?.x ?? 0),y:Number(value)};
            return <div className="flex items-center gap-2"><span className="size-2 rounded-sm" style={{background:entry?.color ?? item.color}}/><span>{entry?.title ?? name}</span><span className="font-mono tabular-nums">{model.tooltip.format(point)}</span></div>;
          }}/>} />
        {model.legend.visible && <ChartLegend content={<ChartLegendContent/>}/>}
        {series.map(series => kind === "line" ? <Line key={series.key} dataKey={series.key} name={series.title} type="linear" stroke={`var(--color-${series.key})`} strokeWidth={2} dot={{r:2}} connectNulls={false} isAnimationActive={false}/>
          : kind === "area" ? <Area key={series.key} dataKey={series.key} name={series.title} type="linear" stroke={`var(--color-${series.key})`} fill={`var(--color-${series.key})`} fillOpacity={0.2} connectNulls={false} isAnimationActive={false}/>
          : kind === "bar" ? <Bar key={series.key} dataKey={series.key} name={series.title} fill={`var(--color-${series.key})`} radius={2} isAnimationActive={false}/>
          : <Scatter key={series.key} dataKey={series.key} data={series.points.filter(point => point.y !== null).map(point => ({ ...point, _series: series.key }))} name={series.title} fill={`var(--color-${series.key})`} isAnimationActive={false}/>)}
      </Engine>
    </ChartContainer>
  </section>;
}
