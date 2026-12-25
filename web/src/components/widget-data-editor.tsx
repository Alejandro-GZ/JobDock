import { useContext, useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { compatibleSourceKinds, type DashboardSourceKind, type DashboardWidget, type DashboardWidgetType } from "@/lib/dashboard-widgets";
import { slicerColumn, useTableColumns } from "@/components/slicer-widget";
import { DashboardFilters } from "@/lib/use-dashboard-filters";
import type { SeriesPoint } from "@/lib/series";

export type NumericWidgetSource = {
    kind: "metric" | "resource";
    name: string;
    title: string;
    unit: string;
    points: SeriesPoint[];
    color?: string;
    format?: (value: number) => string;
    summary?: {
        last: number;
        min: number;
        max: number;
        avg: number;
    };
    phase?: string;
    tags?: string[];
    metadata?: Record<string, unknown>;
    declared?: boolean;
    observed?: boolean;
};
export type WidgetSourceOption = {
    kind: DashboardSourceKind;
    name: string;
    title: string;
    subtype?: string;
    tags?: string[];
    unit?: string;
    phase?: string;
    declared?: boolean;
    observed?: boolean;
};

type Change = React.Dispatch<React.SetStateAction<DashboardWidget>>;

/** Why this draft cannot be shown or saved yet; undefined when it is valid. */
export function widgetDataProblem(draft: DashboardWidget, sources: WidgetSourceOption[]): string | undefined {
    if (scalarConfigurationInvalid(draft))
        return "Domain and thresholds must use finite, increasing values in the selected direction.";
    if (mixedStackUnits(draft, sources))
        return "Stacked charts require every selected series to use the same unit.";
    if (draft.type === "scatterplot")
        return draft.sources.filter(item => item.role === "x" || item.role === "y").length < 2 ? "Choose an X and a Y series." : undefined;
    const minimum = draft.type === "starplot" ? 3 : 1;
    return draft.sources.length < minimum ? minimum === 1 ? "Choose a data source." : `Choose at least ${minimum} series.` : undefined;
}
function mixedStackUnits(draft: DashboardWidget, sources: WidgetSourceOption[]) {
    if (draft.type !== "stacked_bar" && !(draft.type === "area_chart" && draft.appearance?.stack_mode === "stacked"))
        return false;
    const units = draft.sources.flatMap(reference => { const source = sources.find(item => sourceKey(item) === sourceKey(reference)); return source ? [source.unit || "unitless"] : []; });
    return new Set(units).size > 1;
}

/** Data fields of one widget. Validation messages come from `widgetDataProblem`. */
export function WidgetDataEditor({ draft, sources, onChange }: { draft: DashboardWidget; sources: WidgetSourceOption[]; onChange: Change }) {
    const numericSources = sources.filter((item): item is NumericWidgetSource => (item.kind === "metric" || item.kind === "resource") && "points" in item), compatibleSources = widgetSourceOptions(draft.type, sources), stepCompatible = draft.sources.length > 0 && draft.sources.every(reference => numericSources.find(item => sourceKey(item) === sourceKey(reference))?.points.some(point => point.step != null)), isMulti = multiSourceWidget(draft.type), minimum = draft.type === "starplot" ? 3 : 1;
    const setSingle = (value: string) => { const item = compatibleSources.find(candidate => sourceKey(candidate) === value); if (item)
        onChange(current => ({ ...current, sources: [{ kind: item.kind, name: item.name }] })); }, setScatter = (role: "x" | "y", value: string) => { const item = numericSources.find(source => sourceKey(source) === value); if (item)
        onChange(current => ({ ...current, sources: [...current.sources.filter(source => source.role !== role), { kind: item.kind, name: item.name, role }] })); }, x = draft.sources.find(item => item.role === "x"), y = draft.sources.find(item => item.role === "y");
    return <div className="@container space-y-4">
    {draft.type === "logs" ? <fieldset className="space-y-2"><legend className="text-sm font-medium">Streams</legend>{(["stdout", "stderr"] as const).map(stream => <label key={stream} className="flex items-center gap-2 rounded-md border p-3 text-sm"><input type="checkbox" checked={draft.sources.some(item => item.kind === "log" && item.name === stream)} onChange={event => { const checked = event.target.checked; onChange(current => ({ ...current, sources: checked ? [...current.sources.filter(item => item.kind !== "log" || item.name !== stream), { kind: "log", name: stream }] : current.sources.filter(item => item.kind !== "log" || item.name !== stream) })); }}/>{stream}</label>)}</fieldset>
            : draft.type === "slicer" ? <SlicerConfiguration draft={draft} sources={compatibleSources} onChange={onChange}/>
            : draft.type === "kpi" || draft.type === "gauge" ? <ScalarConfiguration draft={draft} sources={numericSources} onChange={onChange}/>
                : draft.type === "scatterplot" ? <div className="grid gap-4 @md:grid-cols-2"><SourceSelect label="X series" value={x ? sourceKey(x) : ""} sources={numericSources} onChange={value => setScatter("x", value)}/><SourceSelect label="Y series" value={y ? sourceKey(y) : ""} sources={numericSources} onChange={value => setScatter("y", value)}/></div>
                    : isMulti ? <MultiSourceEditor draft={draft} sources={compatibleSources} minimum={minimum} maximum={draft.type === "starplot" ? 16 : draft.type === "roc_curve" || draft.type === "precision_recall_curve" || draft.type === "calibration_curve" ? 8 : 64} onChange={onChange}/>
                        : <SourceSelect label="Source" value={draft.sources[0] ? sourceKey(draft.sources[0]) : ""} sources={compatibleSources} onChange={setSingle}/>}
    {temporalWidget(draft.type) && <div className="grid grid-cols-2 gap-3"><div><label className="mb-1.5 block text-sm font-medium">Horizontal axis</label><Select value={draft.x_axis ?? "time"} onValueChange={value => onChange(current => ({ ...current, x_axis: value as "time" | "step" }))}><SelectTrigger aria-label="Horizontal axis"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="time">Captured time</SelectItem><SelectItem value="step" disabled={!stepCompatible}>Step</SelectItem></SelectContent></Select></div><TimeRangeConfiguration draft={draft} onChange={onChange}/></div>}
    </div>;
}

/** One table column, or any number of numeric series, never both. */
function SlicerConfiguration({ draft, sources, onChange }: { draft: DashboardWidget; sources: WidgetSourceOption[]; onChange: Change }) {
    const tables = sources.filter(item => item.kind === "table"), numeric = sources.filter(item => item.kind !== "table"), table = draft.sources.find(item => item.kind === "table"), series = "series:";
    const context = useContext(DashboardFilters), columns = useTableColumns(context?.jobID ?? "", context?.attemptID ?? "", context ? table?.name : undefined);
    const choose = (value: string) => { const item = tables.find(candidate => sourceKey(candidate) === value); onChange(current => ({ ...current, table_columns: undefined, ...(item ? { sources: [{ kind: item.kind, name: item.name }], slicer_dimension: undefined } : { sources: numeric.map(({ kind, name }) => ({ kind, name })).slice(0, 64), slicer_dimension: "series" }) })); };
    return <div className="space-y-4">
      <div><label className="mb-1.5 block text-sm font-medium">Filter by</label><Select value={table ? sourceKey(table) : draft.sources.length ? series : ""} onValueChange={choose}><SelectTrigger aria-label="Filter by"><SelectValue placeholder="Select a source"/></SelectTrigger><SelectContent>{tables.map(source => <SelectItem key={sourceKey(source)} value={sourceKey(source)}>{sourceOptionLabel(source)}</SelectItem>)}{!!numeric.length && <SelectItem value={series}>Metrics and resources</SelectItem>}</SelectContent></Select></div>
      {table ? !!columns?.length && <div><label className="mb-1.5 block text-sm font-medium">Column</label><Select value={slicerColumn(draft, columns)?.name} onValueChange={value => onChange(current => ({ ...current, table_columns: [value] }))}><SelectTrigger aria-label="Column"><SelectValue/></SelectTrigger><SelectContent>{columns.map(column => <SelectItem key={column.name} value={column.name}>{column.name}</SelectItem>)}</SelectContent></Select></div>
        : draft.sources.length > 0 && <><div><label className="mb-1.5 block text-sm font-medium">Values</label><Select value={draft.slicer_dimension ?? "series"} onValueChange={value => onChange(current => ({ ...current, slicer_dimension: value as DashboardWidget["slicer_dimension"] }))}><SelectTrigger aria-label="Values"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="series">Series names</SelectItem><SelectItem value="step">Step range</SelectItem><SelectItem value="time">Time range</SelectItem></SelectContent></Select></div>
          <MultiSourceEditor draft={draft} sources={numeric} minimum={1} maximum={64} onChange={onChange}/></>}
    </div>;
}

function MultiSourceEditor({ draft, sources, minimum, maximum, onChange }: {
    draft: DashboardWidget;
    sources: WidgetSourceOption[];
    minimum: number;
    maximum: number;
    onChange: Change;
}) {
    const selected = new Set(draft.sources.map(sourceKey)), available = sources.filter(source => !selected.has(sourceKey(source))), [candidate, setCandidate] = useState("");
    useEffect(() => { if (candidate && !available.some(source => sourceKey(source) === candidate))
        setCandidate(""); }, [candidate, available]);
    const add = () => { const source = available.find(item => sourceKey(item) === candidate); if (source)
        onChange(current => ({ ...current, sources: [...current.sources, { kind: source.kind, name: source.name }] })); };
    return <fieldset className="space-y-2"><legend className="text-sm font-medium">Series</legend><div className="space-y-1 rounded-md border p-2">{draft.sources.map(reference => { const source = sources.find(item => sourceKey(item) === sourceKey(reference)); return <div key={sourceKey(reference)} className="flex h-9 items-center gap-2 rounded px-2 hover:bg-muted"><span className="min-w-0 flex-1 truncate text-sm">{source ? sourceOptionLabel(source) : reference.name}</span>{source?.unit && <span className="text-xs text-muted-foreground">{source.unit}</span>}<Button type="button" variant="ghost" size="icon" className="size-7" aria-label={`Remove ${source?.title ?? reference.name}`} disabled={draft.sources.length <= minimum} onClick={() => onChange(current => ({ ...current, sources: current.sources.filter(item => sourceKey(item) !== sourceKey(reference)) }))}><Trash2 className="size-3.5"/></Button></div>; })}{draft.sources.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">No series selected.</p>}</div><div className="flex gap-2"><Select value={candidate} onValueChange={setCandidate}><SelectTrigger aria-label="Series to add" className="min-w-0 flex-1"><SelectValue placeholder="Add another series"/></SelectTrigger><SelectContent>{available.map(source => <SelectItem key={sourceKey(source)} value={sourceKey(source)}>{sourceOptionLabel(source)}{source.declared && !source.observed ? " · Waiting" : ""}</SelectItem>)}</SelectContent></Select><Button type="button" size="icon" variant="outline" aria-label="Add selected series" disabled={!candidate || draft.sources.length >= maximum} onClick={add}><Plus className="size-4"/></Button></div><p className="text-[11px] text-muted-foreground">{draft.sources.length} of {maximum} sources · minimum {minimum}</p></fieldset>;
}
export function widgetSourceOptions(type: DashboardWidgetType, sources: WidgetSourceOption[]) {
    if (type === "confusion_matrix" || type === "heatmap" || type === "correlation_heatmap")
        return matrixSourcesForWidget(type, sources);
    const kinds = compatibleSourceKinds(type), expected = tableSubtype(type);
    return sources.filter(source => kinds.includes(source.kind) && (source.kind !== "table" || !expected || source.subtype === expected));
}
function tableSubtype(type: DashboardWidgetType) { return type === "roc_curve" ? "roc" : type === "precision_recall_curve" ? "precision_recall" : type === "calibration_curve" ? "calibration" : type === "prediction_vs_actual" || type === "residual_plot" ? "regression_diagnostics" : type === "feature_importance" ? "feature_importance" : type === "shap_summary" ? "shap_attribution" : type === "partial_dependence" ? "partial_dependence" : type === "embedding_scatter" || type === "cluster_scatter" ? "projection" : type === "bubble_chart" ? "bubble" : type === "parallel_coordinates" ? "multivariate" : type === "pie_chart" || type === "donut_chart" ? "categorical" : type === "treemap" ? "hierarchy" : type === "waterfall" ? "waterfall" : undefined; }
function multiSourceWidget(type: DashboardWidgetType) { return ["lineplot", "loss_curve", "learning_curve", "anomaly_timeline", "barplot", "area_chart", "stacked_bar", "starplot", "histogram", "boxplot", "violin", "roc_curve", "precision_recall_curve", "calibration_curve"].includes(type); }
export function temporalWidget(type: DashboardWidgetType) { return ["lineplot", "loss_curve", "learning_curve", "anomaly_timeline", "barplot", "area_chart", "stacked_bar", "scatterplot", "starplot"].includes(type); }
function ScalarConfiguration({ draft, sources, onChange }: {
    draft: DashboardWidget;
    sources: NumericWidgetSource[];
    onChange: Change;
}) { const source = draft.sources[0], setNumber = (key: "target_value" | "warning_value" | "critical_value" | "domain_min" | "domain_max", value: string) => onChange(current => ({ ...current, [key]: value === "" ? undefined : Number(value) })); return <div className="space-y-4"><SourceSelect label="Value source" value={source ? sourceKey(source) : ""} sources={sources} onChange={value => { const item = sources.find(candidate => sourceKey(candidate) === value); if (item)
    onChange(current => ({ ...current, sources: [{ kind: item.kind, name: item.name }] })); }}/><div className="grid gap-4 @md:grid-cols-3"><label className="grid gap-1.5 text-sm font-medium">Aggregation<Select value={draft.scalar_aggregation ?? "last"} onValueChange={value => onChange(current => ({ ...current, scalar_aggregation: value as DashboardWidget["scalar_aggregation"] }))}><SelectTrigger aria-label="Scalar aggregation"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="last">Latest value</SelectItem><SelectItem value="min">Minimum</SelectItem><SelectItem value="max">Maximum</SelectItem><SelectItem value="avg">Average</SelectItem></SelectContent></Select></label>{draft.type === "gauge" && <label className="grid gap-1.5 text-sm font-medium">Presentation<Select value={draft.gauge_style ?? "gauge"} onValueChange={value => onChange(current => ({ ...current, gauge_style: value as "gauge" | "bullet" }))}><SelectTrigger aria-label="Gauge presentation"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="gauge">Gauge</SelectItem><SelectItem value="bullet">Bullet</SelectItem></SelectContent></Select></label>}<label className="grid gap-1.5 text-sm font-medium">Threshold direction<Select value={draft.threshold_direction ?? "higher_is_worse"} onValueChange={value => onChange(current => ({ ...current, threshold_direction: value as DashboardWidget["threshold_direction"] }))}><SelectTrigger aria-label="Threshold direction"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="higher_is_worse">Higher is worse</SelectItem><SelectItem value="lower_is_worse">Lower is worse</SelectItem></SelectContent></Select></label></div>{draft.type === "kpi" && <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm"><input type="checkbox" checked={draft.show_delta ?? false} onChange={event => onChange(current => ({ ...current, show_delta: event.target.checked }))}/>Show delta from previous observation</label>}<fieldset className="grid gap-3 rounded-md border p-3 @md:grid-cols-3"><legend className="px-1 text-sm font-medium">Targets and thresholds</legend><ScalarNumber label="Target" value={draft.target_value} onChange={value => setNumber("target_value", value)}/><ScalarNumber label="Warning" value={draft.warning_value} onChange={value => setNumber("warning_value", value)}/><ScalarNumber label="Critical" value={draft.critical_value} onChange={value => setNumber("critical_value", value)}/></fieldset><fieldset className="grid gap-3 rounded-md border p-3 @md:grid-cols-2"><legend className="px-1 text-sm font-medium">Domain</legend><ScalarNumber label="Minimum" value={draft.domain_min} onChange={value => setNumber("domain_min", value)}/><ScalarNumber label="Maximum" value={draft.domain_max} onChange={value => setNumber("domain_max", value)}/></fieldset></div>; }
function ScalarNumber({ label, value, onChange }: {
    label: string;
    value?: number;
    onChange: (value: string) => void;
}) { return <label className="grid gap-1 text-xs text-muted-foreground">{label}<input aria-label={label} type="number" step="any" className="h-9 rounded-md border bg-background px-3 text-sm text-foreground" value={value ?? ""} onChange={event => onChange(event.target.value)}/></label>; }
export function scalarConfigurationInvalid(widget: DashboardWidget) { if (widget.type !== "kpi" && widget.type !== "gauge")
    return false; const values = [widget.target_value, widget.warning_value, widget.critical_value, widget.domain_min, widget.domain_max].filter(value => value != null); if (values.some(value => !Number.isFinite(value)))
    return true; if (widget.domain_min != null && widget.domain_max != null && widget.domain_min >= widget.domain_max)
    return true; if (widget.warning_value != null && widget.critical_value != null)
    return widget.threshold_direction === "lower_is_worse" ? widget.warning_value <= widget.critical_value : widget.warning_value >= widget.critical_value; return false; }
function TimeRangeConfiguration({ draft, onChange }: {
    draft: DashboardWidget;
    onChange: Change;
}) { return <div><label className="mb-1.5 block text-sm font-medium">Time range</label><Select value={draft.time_range ?? "all"} onValueChange={value => onChange(current => ({ ...current, time_range: value as DashboardWidget["time_range"] }))}><SelectTrigger aria-label="Time range"><SelectValue /></SelectTrigger><SelectContent>{(["1h", "6h", "24h", "7d", "all"] as const).map(value => <SelectItem key={value} value={value}>{value === "all" ? "All" : value}</SelectItem>)}</SelectContent></Select></div>; }
function SourceSelect({ label, value, sources, onChange }: {
    label: string;
    value: string;
    sources: WidgetSourceOption[];
    onChange: (value: string) => void;
}) { return <div><label className="mb-1.5 block text-sm font-medium">{label}</label><Select value={value} onValueChange={onChange}><SelectTrigger aria-label={label}><SelectValue placeholder="Select a source"/></SelectTrigger><SelectContent>{sources.map(source => <SelectItem key={sourceKey(source)} value={sourceKey(source)}>{sourceOptionLabel(source)}{source.declared && !source.observed ? " · Waiting" : ""}</SelectItem>)}</SelectContent></Select></div>; }
export function sourceKey(source: {
    kind: string;
    name: string;
}) { return `${source.kind}:${source.name}`; }
function sourceOptionLabel(source: WidgetSourceOption) { return source.phase ? `${source.phase} · ${source.title}` : source.title; }
function matrixSourcesForWidget(type: DashboardWidgetType, sources: WidgetSourceOption[]) { return sources.filter(item => item.kind === "matrix" && (type === "heatmap" ? item.subtype === "heatmap" : type === "correlation_heatmap" ? item.subtype === "correlation" : item.subtype === "confusion_matrix" || !item.subtype)); }
