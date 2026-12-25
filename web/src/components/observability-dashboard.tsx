import { Dialog, DialogContent } from "@/components/motion-primitives/dialog";
import { DashboardGrid, dashboardCellAt } from "@/components/dashboard-grid";
import { useMotionPreference } from "@/lib/motion";
import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type DragEvent, type ReactNode } from "react";
import { AlignVerticalJustifyStart, CopyPlus, Download, GripVertical, LayoutDashboard, Maximize2, PaintBucket, Paintbrush, Redo2, Settings2, Trash2, TriangleAlert, Undo2 } from "lucide-react";
import { ConfusionMatrixWidget } from "@/components/confusion-matrix-widget";
import { DataGridWidget } from "@/components/data-grid-widget";
import type { StreamName } from "@/components/live-logs";
import { ProgressWidget } from "@/components/progress-widget";
import { ScalarSummaryWidget } from "@/components/scalar-summary-widget";
import { type ChartMarker } from "@/components/time-series-chart";
import { WidgetDataEditor, sourceKey, temporalWidget, widgetDataProblem, widgetSourceOptions, type NumericWidgetSource, type WidgetSourceOption } from "@/components/widget-data-editor";
import { InspectorTabs, WidgetInspector, appearancePreview, applyAppearance, widgetLabel, type AppearanceDragState, type InspectorTab } from "@/components/widget-inspector";
import { WidgetLibrary } from "@/components/widget-library";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { arrangeDashboardWidgets, duplicateDashboardWidget, insertDashboardWidget, tidyDashboardWidgets } from "@/lib/dashboard-arrange";
import { layoutToDashboardWidgets } from "@/lib/dashboard-layout";
import { createDashboardWidget, defaultDashboardWidgets, restoreDashboardWidgets, type DashboardAppearance, type DashboardSourceKind, type DashboardSources, type DashboardWidget, type DashboardWidgetType } from "@/lib/dashboard-widgets";
import { effectiveColors, gradientFromColors, paletteByRef, supportsGradient } from "@/lib/dashboard-palettes";
import { useUndoHistory } from "@/lib/use-undo-history";
import { downloadCsv, widgetCsv } from "@/lib/widget-csv";
import type { DistributionObservation, MatrixObservation, ObservableSourceDescriptor, ProgressState } from "@/types";
export type { NumericWidgetSource } from "@/components/widget-data-editor";
const DistributionWidget = lazy(() => import("@/components/distribution-widget").then(module => ({ default: module.DistributionWidget })));
const EvaluationCurveWidget = lazy(() => import("@/components/evaluation-curve-widget").then(module => ({ default: module.EvaluationCurveWidget })));
const FeatureImportanceWidget = lazy(() => import("@/components/feature-importance-widget").then(module => ({ default: module.FeatureImportanceWidget })));
const HeatmapWidget = lazy(() => import("@/components/heatmap-widget").then(module => ({ default: module.HeatmapWidget })));
const ObservationPlot = lazy(() => import("@/components/observation-plot").then(module => ({ default: module.ObservationPlot })));
const PartialDependenceWidget = lazy(() => import("@/components/partial-dependence-widget").then(module => ({ default: module.PartialDependenceWidget })));
const ProjectionScatterWidget = lazy(() => import("@/components/projection-scatter-widget").then(module => ({ default: module.ProjectionScatterWidget })));
const RegressionDiagnosticsWidget = lazy(() => import("@/components/regression-diagnostics-widget").then(module => ({ default: module.RegressionDiagnosticsWidget })));
const ShapSummaryWidget = lazy(() => import("@/components/shap-summary-widget").then(module => ({ default: module.ShapSummaryWidget })));
const StarPlot = lazy(() => import("@/components/star-plot").then(module => ({ default: module.StarPlot })));
const TabularChartWidget = lazy(() => import("@/components/tabular-chart-widget").then(module => ({ default: module.TabularChartWidget })));
const LiveLogs = lazy(() => import("@/components/live-logs").then(module => ({ default: module.LiveLogs })));

type Props = {
    jobID: string;
    attemptID: string;
    ready: boolean;
    numericSources: NumericWidgetSource[];
    observableSources?: ObservableSourceDescriptor[];
    progress?: ProgressState;
    matrices: MatrixObservation[];
    distributions?: DistributionObservation[];
    markers: ChartMarker[];
    initialWidgets?: DashboardWidget[] | null;
    dashboardAppearance?: DashboardAppearance;
    onDashboardAppearanceChange?: (appearance?: DashboardAppearance) => void;
    onWidgetsChange?: (widgets: DashboardWidget[]) => void;
    onWidgetsReady?: (widgets: DashboardWidget[]) => void;
    replacement?: {
        key: string;
        widgets: DashboardWidget[];
    };
    editMode?: boolean;
    /** Bare canvas for previews: no time range bar and no widget actions. */
    embedded?: boolean;
    sourceWarnings?: Array<{ widgetID?: string; source?: string; message: string }>;
};
const DashboardAppearanceContext = createContext<DashboardAppearance | undefined>(undefined);
type PaintTarget = { widgetID: string; seriesKey?: string };
type Snapshot = { widgets: DashboardWidget[]; appearance?: DashboardAppearance };
type TimeRange = NonNullable<DashboardWidget["time_range"]>;
const wideEditorQuery = "(min-width: 1280px)";

export function ObservabilityDashboard({ jobID, attemptID, ready, numericSources, observableSources = [], progress, matrices, distributions = [], markers, initialWidgets = null, dashboardAppearance, onDashboardAppearanceChange, onWidgetsChange, onWidgetsReady, replacement, editMode: requestedEditMode = false, sourceWarnings = [], embedded = false }: Props) {
    const [wideEditor, setWideEditor] = useState(() => window.matchMedia(wideEditorQuery).matches);
    useEffect(() => {
        const query = window.matchMedia(wideEditorQuery);
        const update = () => setWideEditor(query.matches);
        query.addEventListener("change", update);
        return () => query.removeEventListener("change", update);
    }, []);
    const editMode = requestedEditMode && wideEditor;
    /** Small screens edit what a widget shows, not where it sits. */
    const compactEdit = requestedEditMode && !wideEditor && !embedded;
    const reduced = useMotionPreference(), [resizing, setResizing] = useState(false), [resizePreview, setResizePreview] = useState<DashboardWidget[] | null>(null);
    const [widgets, setWidgets] = useState<DashboardWidget[]>([]), [preview, setPreview] = useState<DashboardWidget[] | null>(null), [dragging, setDragging] = useState("");
    const [libraryOpen, setLibraryOpen] = useState(true), [inspectorOpen, setInspectorOpen] = useState(true), [inspectorTab, setInspectorTab] = useState<InspectorTab>("data"), [selectedID, setSelectedID] = useState(""), [configuringID, setConfiguringID] = useState("");
    const [appearanceDrag, setAppearanceDrag] = useState<AppearanceDragState>(), [paintTarget, setPaintTarget] = useState<PaintTarget>();
    const [timeRange, setTimeRange] = useState<TimeRange>(), [expandedID, setExpandedID] = useState("");
    const section = useRef<HTMLElement>(null), initialized = useRef(""), appliedReplacement = useRef(""), hydrating = useRef(false), observedWidgets = useRef(widgets), palette = useRef<DashboardWidget | undefined>(undefined);
    const history = useUndoHistory<Snapshot>(), clearHistory = history.clear;
    const sourceOptions = useMemo<WidgetSourceOption[]>(() => {
        const options: WidgetSourceOption[] = [...numericSources];
        for (const descriptor of observableSources) {
            const kind = descriptor.type as DashboardSourceKind;
            if ((kind !== "matrix" && kind !== "progress" && kind !== "distribution" && kind !== "table") || options.some(item => item.kind === kind && item.name === descriptor.name))
                continue;
            options.push({ kind, name: descriptor.name, title: descriptor.name, subtype: kind === "matrix" ? matrixSubtype(descriptor.subtype, descriptor.tags) : descriptor.subtype, tags: descriptor.tags, unit: descriptor.unit, phase: descriptor.phase, declared: descriptor.declared, observed: descriptor.observed });
        }
        for (const matrix of matrices)
            if (!options.some(item => item.kind === "matrix" && item.name === matrix.name))
                options.push({ kind: "matrix", name: matrix.name, title: matrix.name, subtype: matrix.matrix_type, tags: matrix.tags, unit: matrix.unit, observed: true });
        for (const item of distributions)
            if (!options.some(option => option.kind === "distribution" && option.name === item.name))
                options.push({ kind: "distribution", name: item.name, title: item.name, unit: item.unit, observed: true });
        if (hasProgress(progress) && !options.some(item => item.kind === "progress"))
            options.push({ kind: "progress", name: "progress", title: "Progress", observed: true });
        return options;
    }, [numericSources, observableSources, matrices, distributions, progress]);
    const sources = useMemo<DashboardSources>(() => ({ metrics: numericSources.filter(item => item.kind === "metric").map(item => item.name), resources: numericSources.filter(item => item.kind === "resource").map(item => item.name), matrices: sourceOptions.filter(item => item.kind === "matrix").map(item => item.name), matrix_types: Object.fromEntries(sourceOptions.filter(item => item.kind === "matrix").map(item => [item.name, item.subtype ?? "confusion_matrix"])), distributions: sourceOptions.filter(item => item.kind === "distribution").map(item => item.name), tables: sourceOptions.filter(item => item.kind === "table").map(item => item.name), table_types: Object.fromEntries(sourceOptions.filter(item => item.kind === "table").map(item => [item.name, item.subtype ?? "table"])), progress: sourceOptions.some(item => item.kind === "progress"), logs: true }), [numericSources, sourceOptions]);
    const hasData = useCallback((type: DashboardWidgetType) => type === "logs" || widgetSourceOptions(type, sourceOptions).some(item => item.observed || !item.declared && (!("points" in item) || (item as NumericWidgetSource).points.length > 0)), [sourceOptions]);
    useEffect(() => {
        if (!ready || initialized.current === attemptID) return;
        initialized.current = attemptID; hydrating.current = true; clearHistory();
        setWidgets(restoreDashboardWidgets(initialWidgets) ?? defaultDashboardWidgets(sources));
    }, [attemptID, ready, sources, initialWidgets, clearHistory]);
    useEffect(() => {
        if (!replacement || replacement.key === appliedReplacement.current) return;
        appliedReplacement.current = replacement.key; hydrating.current = true; clearHistory();
        setWidgets(restoreDashboardWidgets(replacement.widgets) ?? []);
    }, [replacement, clearHistory]);
    useEffect(() => {
        if (observedWidgets.current === widgets) return;
        observedWidgets.current = widgets;
        if (hydrating.current) { hydrating.current = false; return; }
        if (initialized.current === attemptID && ready) onWidgetsChange?.(widgets);
    }, [widgets, attemptID, ready, onWidgetsChange]);
    useEffect(() => { if (initialized.current === attemptID && ready) onWidgetsReady?.(widgets); }, [widgets, attemptID, ready, onWidgetsReady]);
    useEffect(() => {
        if (editMode) { setExpandedID(""); return; }
        setPreview(null); setDragging(""); setResizing(false); setResizePreview(null); setSelectedID("");
    }, [editMode]);

    const displayed = preview ?? widgets, ordered = [...(resizePreview ?? displayed)].sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
    const selected = widgets.find(item => item.id === selectedID), expanded = widgets.find(item => item.id === expandedID), configuring = compactEdit ? widgets.find(item => item.id === configuringID) : undefined;
    /** Every edit goes through here, so each one is a single undo step. */
    const commit = (next: DashboardWidget[], group?: string) => { history.record({ widgets, appearance: dashboardAppearance }, group); setWidgets(next); };
    const update = (next: DashboardWidget) => commit(widgets.map(item => item.id === next.id ? next : item), `edit:${next.id}`);
    const changeAppearance = (next?: DashboardAppearance) => { history.record({ widgets, appearance: dashboardAppearance }); onDashboardAppearanceChange?.(next); };
    const restore = (snapshot?: Snapshot) => {
        if (!snapshot) return;
        if (snapshot.appearance !== dashboardAppearance) onDashboardAppearanceChange?.(snapshot.appearance);
        if (snapshot.widgets !== widgets) setWidgets(snapshot.widgets);
    };
    const undo = () => restore(history.undo({ widgets, appearance: dashboardAppearance })), redo = () => restore(history.redo({ widgets, appearance: dashboardAppearance }));
    const reveal = (id: string) => { setSelectedID(id); requestAnimationFrame(() => [...section.current?.querySelectorAll<HTMLElement>("[data-widget-id]") ?? []].find(tile => tile.dataset.widgetId === id)?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" })); };
    const add = (type: DashboardWidgetType) => { const item = createDashboardWidget(type, sources); commit(insertDashboardWidget(widgets, item)); reveal(item.id); };
    const duplicate = (id: string) => { const copyID = createDashboardWidget("kpi", sources).id; commit(duplicateDashboardWidget(widgets, id, copyID)); reveal(copyID); };
    const remove = (id: string) => { commit(widgets.filter(item => item.id !== id)); if (selectedID === id) setSelectedID(""); };
    const configure = (id: string, tab: InspectorTab) => { setSelectedID(id); setInspectorTab(tab); setInspectorOpen(true); };

    const shortcuts = useRef<(event: KeyboardEvent) => void>(() => undefined);
    shortcuts.current = event => {
        const target = event.target instanceof Element ? event.target : null;
        if (event.defaultPrevented || event.altKey || target?.closest("input, textarea, select, [contenteditable=true], [role=dialog], [role=alertdialog], [role=menu], [role=listbox], [role=combobox]")) return;
        const command = event.ctrlKey || event.metaKey, key = event.key.toLowerCase();
        if (command && key === "z") { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
        else if (command && key === "y") { event.preventDefault(); redo(); }
        else if (command && key === "d" && selected) { event.preventDefault(); duplicate(selected.id); }
        else if (!command && (key === "delete" || key === "backspace") && selected) { event.preventDefault(); remove(selected.id); }
        else if (!command && key === "escape" && selected) setSelectedID("");
    };
    useEffect(() => {
        if (!editMode) return;
        const listen = (event: KeyboardEvent) => shortcuts.current(event);
        window.addEventListener("keydown", listen);
        return () => window.removeEventListener("keydown", listen);
    }, [editMode]);

    const finishDrag = () => { setPreview(null); setDragging(""); setAppearanceDrag(undefined); setPaintTarget(undefined); palette.current = undefined; };
    const over = (event: DragEvent, target: PaintTarget) => {
        const types = event.dataTransfer.types;
        if (types.includes("text/jobdock-dashboard-palette")) { event.preventDefault(); setPaintTarget({ widgetID: "dashboard" }); return; }
        if (types.some(type => type.startsWith("text/jobdock-appearance"))) { if (target.widgetID !== "dashboard") { event.preventDefault(); setPaintTarget(target); } return; }
        const grid = section.current?.querySelector("[data-dashboard-grid]");
        if (!palette.current || !grid) return;
        event.preventDefault();
        const cell = dashboardCellAt(grid, event.clientX, event.clientY), next = insertDashboardWidget(widgets, palette.current, cell);
        setPreview(current => sameLayout(current, next) ? current : next);
    };
    const drop = (event: DragEvent, target?: DashboardWidget, seriesKey?: string) => {
        event.preventDefault();
        const data = (type: string) => event.dataTransfer.getData(`text/jobdock-${type}`), dashboardPalette = data("dashboard-palette"), paletteID = data("appearance-palette"), color = data("appearance-color"), clear = data("appearance-clear");
        if (dashboardPalette) changeAppearance({ schema_version: 1, palette: { id: dashboardPalette, version: 1 } });
        else if (target && (paletteID || color || clear)) {
            if (seriesKey) update(withSeriesColor(target, seriesKey, clear ? undefined : color || paletteByRef({ id: paletteID, version: 1 })?.colors[0]));
            else update(applyAppearance(target, clear ? { kind: "clear", value: "clear" } : paletteID ? { kind: "palette", value: paletteID } : { kind: "color", value: color }));
        }
        else if (palette.current) { const added = palette.current; commit(preview ?? insertDashboardWidget(widgets, added)); setSelectedID(added.id); }
        finishDrag();
    };
    const leave = (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) { setPaintTarget(undefined); if (event.currentTarget.hasAttribute("data-dashboard-canvas")) setPreview(null); } };

    const temporal = widgets.some(item => temporalWidget(item.type));
    const view = (widget: DashboardWidget) => <DashboardWidgetView jobID={jobID} attemptID={attemptID} widget={!editMode && timeRange && temporalWidget(widget.type) ? { ...widget, time_range: timeRange } : widget} numericSources={numericSources} sourceOptions={sourceOptions} progress={progress} matrices={matrices} distributions={distributions} markers={markers} editing={editMode} onUpdate={next => update(timeRange && temporalWidget(widget.type) ? { ...next, time_range: next.time_range === timeRange ? widget.time_range : next.time_range } : next)}/>;
    const canvasStyle: CSSProperties = { background: paintTarget?.widgetID === "dashboard" && appearanceDrag ? appearancePreview(appearanceDrag) : paletteByRef(dashboardAppearance?.palette)?.surface?.background };
    return <DashboardAppearanceContext.Provider value={dashboardAppearance}><section ref={section} aria-label="Metrics dashboard" className="relative flex h-full min-h-0 flex-col">
    {requestedEditMode && !wideEditor && <p role="status" className="mx-2 mb-2 shrink-0 rounded border bg-background p-2 text-xs shadow">Layout editing is available on screens at least 1280px wide. Here you can change what each widget shows and how it looks.</p>}
    {!ready ? <div className="h-full animate-pulse rounded-md bg-muted/30 motion-reduce:animate-none"/> : <>
      {editMode ? <div role="toolbar" aria-label="Dashboard editing" className="flex h-10 shrink-0 items-center gap-1 border-b px-1.5">
          <ToolbarButton label="Undo" hint="Undo (Ctrl+Z)" icon={<Undo2 className="size-4"/>} disabled={!history.canUndo} onClick={undo}/>
          <ToolbarButton label="Redo" hint="Redo (Ctrl+Y)" icon={<Redo2 className="size-4"/>} disabled={!history.canRedo} onClick={redo}/>
          <span className="mx-1 h-5 w-px bg-border" aria-hidden/>
          <ToolbarButton label="Close gaps" hint="Move widgets up to close empty rows" icon={<AlignVerticalJustifyStart className="size-4"/>} disabled={!widgets.length} onClick={() => commit(tidyDashboardWidgets(widgets))}/>
          <p className="ml-2 truncate text-xs text-muted-foreground">{selected ? "Ctrl+D duplicates, Delete removes, Esc clears the selection." : "Drag widgets to arrange them. Changes are saved automatically."}</p>
        </div>
        : temporal && !embedded && <div role="group" aria-label="Dashboard time range" className="mb-1.5 flex shrink-0 flex-wrap items-center gap-0.5">{([undefined, "1h", "6h", "24h", "7d", "all"] as const).map(value => <button type="button" key={value ?? "saved"} aria-pressed={timeRange === value} title={value ? undefined : "Use the range saved in each widget"} onClick={() => setTimeRange(value)} className={cn("h-7 rounded-md px-2.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring", timeRange === value ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground")}>{value === undefined ? "As saved" : value === "all" ? "All" : `Last ${value}`}</button>)}</div>}
      <div className="flex min-h-0 flex-1 overflow-hidden bg-background">
      {editMode && <WidgetLibrary open={libraryOpen} onToggle={() => setLibraryOpen(value => !value)} hasData={hasData} onAdd={add} onDragStart={(event, type) => { const item = createDashboardWidget(type, sources); palette.current = item; setDragging(item.id); event.dataTransfer.effectAllowed = "copy"; event.dataTransfer.setData("text/jobdock-widget-type", type); }} onDragEnd={finishDrag}/>}
      <div data-dashboard-canvas className={cn("relative min-w-0 flex-1 overflow-auto", editMode && "dashboard-canvas-grid p-2")} style={canvasStyle} onClick={event => { if (editMode && !(event.target as Element).closest("[data-widget-id]")) setSelectedID(""); }} onDragOver={event => over(event, { widgetID: "dashboard" })} onDragLeave={leave} onDrop={event => drop(event)}>
        {editMode && dragging && <div className="pointer-events-none absolute inset-1 rounded-md border-2 border-dashed border-primary/50" aria-hidden/>}
        {ordered.length === 0 && <div className="absolute inset-2"><EmptyDashboard editing={editMode}/></div>}
        <DashboardGrid widgets={displayed} editing={editMode} direct={Boolean(dragging) || resizing} reduced={reduced}
          onDragStart={id => { setDragging(id); setSelectedID(id); }} onDragStop={layout => { commitLayout(layout); finishDrag(); }}
          onResizeStart={id => { setResizing(true); setSelectedID(id); }} onResize={layout => setResizePreview(layoutToDashboardWidgets(layout, widgets))} onResizeStop={layout => { commitLayout(layout); setResizePreview(null); setResizing(false); }}>
          {ordered.map(widget => {
            const warning = sourceWarnings.find(item => item.widgetID === widget.id || widget.sources.some(source => item.source === `${source.kind}:${source.name}`));
            return <div key={widget.id} data-widget-id={widget.id} data-widget-type={widget.type} data-position={`${widget.position.x},${widget.position.y}`} data-size={`${widget.size.columns}x${widget.size.rows}`} data-layout-motion={editMode && !reduced && !dragging && !resizing ? "enabled" : "disabled"} className={cn("group/tile relative min-h-0 min-w-0", editMode && selectedID === widget.id && "z-10")}
              onDragOver={event => { event.stopPropagation(); over(event, { widgetID: widget.id }); }} onDragLeave={leave} onDrop={event => { event.stopPropagation(); drop(event, widget); }}>
              {warning && <span role="note" title={warning.message} className="absolute right-1 top-1 z-40 grid size-5 place-items-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300"><TriangleAlert className="size-3.5"/><span className="sr-only">Export note: {warning.message}</span></span>}
              {editMode ? <EditWidgetShell widget={widget} selected={selectedID === widget.id} appearanceDrag={appearanceDrag} paintTarget={paintTarget}
                  onSeriesOver={(event, seriesKey) => { event.stopPropagation(); over(event, { widgetID: widget.id, seriesKey }); }} onSeriesLeave={leave} onSeriesDrop={(event, seriesKey) => { event.stopPropagation(); drop(event, widget, seriesKey); }}
                  onSelect={() => setSelectedID(widget.id)} onConfigure={tab => configure(widget.id, tab)} onDuplicate={() => duplicate(widget.id)} onRemove={() => remove(widget.id)}
                  onNudge={(dx, dy, resize) => { const next = arrangeDashboardWidgets(widgets, widget.id, resize ? { w: Math.min(12 - widget.position.x, widget.size.columns + dx), h: widget.size.rows + dy } : { x: widget.position.x + dx, y: widget.position.y + dy }); if (!sameLayout(widgets, next)) commit(next, `nudge:${widget.id}`); }}>{view(widget)}</EditWidgetShell>
                : <>{view(widget)}{compactEdit ? <CompactEditActions type={widget.type} name={widget.title || widgetLabel(widget.type)} onConfigure={tab => { setInspectorTab(tab); setConfiguringID(widget.id); }}/> : !embedded && <WidgetViewActions widget={timeRange && temporalWidget(widget.type) ? { ...widget, time_range: timeRange } : widget} numericSources={numericSources} onExpand={() => setExpandedID(widget.id)}/>}</>}
            </div>;
          })}
        </DashboardGrid>
      </div>
      {editMode && <WidgetInspector open={inspectorOpen} onToggle={() => setInspectorOpen(value => !value)} tab={inspectorTab} onTabChange={setInspectorTab} widget={selected} sources={sourceOptions} dashboardSources={sources} onUpdate={update} dashboardAppearance={dashboardAppearance} onDashboardAppearanceChange={changeAppearance} onDragState={setAppearanceDrag} onDragEnd={finishDrag}/>}
    </div></>}
    <Dialog open={!!configuring} onOpenChange={open => { if (!open) setConfiguringID(""); }}><DialogContent className="flex h-[85dvh] max-w-lg flex-col p-0">{configuring && <><DialogHeader className="shrink-0 px-4 pr-10 pt-4"><DialogTitle>Settings · {configuring.title || widgetLabel(configuring.type)}</DialogTitle><DialogDescription>Changes are saved automatically.</DialogDescription></DialogHeader><InspectorTabs tab={inspectorTab} onTabChange={setInspectorTab} widget={configuring} sources={sourceOptions} dashboardSources={sources} onUpdate={update} dashboardAppearance={dashboardAppearance} onDashboardAppearanceChange={changeAppearance}/></>}</DialogContent></Dialog>
    <Dialog open={!!expanded} onOpenChange={open => { if (!open) setExpandedID(""); }}><DialogContent className="flex h-[92dvh] max-w-[96vw] flex-col">{expanded && <><DialogHeader className="shrink-0 pr-8"><DialogTitle>{expanded.title || widgetLabel(expanded.type)}</DialogTitle><DialogDescription className="truncate">{sourceDescription(expanded)}</DialogDescription></DialogHeader><div className="min-h-0 flex-1">{view(expanded)}</div></>}</DialogContent></Dialog>
  </section></DashboardAppearanceContext.Provider>;

    function commitLayout(layout: Parameters<typeof layoutToDashboardWidgets>[0]) { const next = layoutToDashboardWidgets(layout, widgets); if (!sameLayout(widgets, next)) commit(next); }
}
function sameLayout(a: DashboardWidget[] | null, b: DashboardWidget[]) {
    return !!a && a.length === b.length && a.every((item, index) => item.id === b[index].id && item.position.x === b[index].position.x && item.position.y === b[index].position.y && item.size.columns === b[index].size.columns && item.size.rows === b[index].size.rows);
}
function withSeriesColor(widget: DashboardWidget, key: string, color?: string): DashboardWidget {
    const entry = { ...widget.appearance?.series?.[key] }, series = { ...widget.appearance?.series };
    if (color) entry.color = color; else delete entry.color;
    if (Object.keys(entry).length) series[key] = entry; else delete series[key];
    return { ...widget, appearance: { schema_version: 1, ...widget.appearance, series } };
}
function ToolbarButton({ label, hint, icon, ...props }: { label: string; hint: string; icon: ReactNode } & ComponentProps<typeof Button>) {
    return <Tooltip><TooltipTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-8" aria-label={label} {...props}>{icon}</Button></TooltipTrigger><TooltipContent>{hint}</TooltipContent></Tooltip>;
}

/** Live preview under a selection layer: grab it anywhere, act on it from its toolbar. */
function EditWidgetShell({ widget, selected, appearanceDrag, paintTarget, children, onSelect, onNudge, onConfigure, onDuplicate, onRemove, onSeriesOver, onSeriesLeave, onSeriesDrop }: {
    widget: DashboardWidget;
    selected: boolean;
    appearanceDrag?: AppearanceDragState;
    paintTarget?: PaintTarget;
    children: ReactNode;
    onSelect: () => void;
    onNudge: (dx: number, dy: number, resize: boolean) => void;
    onConfigure: (tab: InspectorTab) => void;
    onDuplicate: () => void;
    onRemove: () => void;
    onSeriesOver: (event: DragEvent, key: string) => void;
    onSeriesLeave: (event: DragEvent) => void;
    onSeriesDrop: (event: DragEvent, key: string) => void;
}) {
    const label = widgetLabel(widget.type), arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const painting = appearanceDrag && appearanceDrag.kind !== "dashboard", target = painting && paintTarget?.widgetID === widget.id ? paintTarget : undefined;
    return <>
      <div inert className="pointer-events-none h-full select-none">{children}</div>
      <div data-widget-surface className={cn("dashboard-drag-handle absolute inset-0 z-20 cursor-grab touch-none rounded-md ring-inset active:cursor-grabbing", selected ? "ring-2 ring-primary" : "ring-primary/40 hover:ring-1 group-focus-within/tile:ring-1")} onClick={onSelect} onDoubleClick={() => onConfigure("data")}/>
      {target && !target.seriesKey && <div data-paint-preview="widget" className="pointer-events-none absolute inset-0 z-30 grid place-items-center rounded-md border-2 border-current" style={{ background: appearancePreview(appearanceDrag!) }}><span className="rounded-full bg-background/85 p-2 shadow"><PaintBucket className="size-5"/></span></div>}
      {painting && widget.sources.length > 0 && <div className="pointer-events-none absolute inset-x-2 bottom-2 z-40 flex flex-wrap justify-center gap-1.5">{widget.sources.map(source => { const key = sourceKey(source), active = target?.seriesKey === key; return <span data-series-target data-paint-preview={active ? "series" : undefined} key={`${key}:${source.role ?? ""}`} className="pointer-events-auto flex max-w-48 items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs shadow-sm" style={active ? { background: appearancePreview(appearanceDrag!) } : undefined}
        onDragOver={event => onSeriesOver(event, key)} onDragLeave={onSeriesLeave} onDrop={event => onSeriesDrop(event, key)}><i className="size-2 shrink-0 rounded-full" style={{ background: widget.appearance?.series?.[key]?.color ?? "var(--muted-foreground)" }}/><span className="truncate">{source.name}</span></span>; })}</div>}
      <div role="toolbar" aria-label={`${widget.title || label} widget actions`} className={cn("absolute right-1 top-1 z-30 flex rounded-md border bg-popover p-0.5 shadow-sm transition-opacity motion-reduce:transition-none", painting ? "invisible" : selected ? "opacity-100" : "opacity-0 focus-within:opacity-100 group-hover/tile:opacity-100")}>
        <button type="button" className="dashboard-drag-handle grid size-7 cursor-grab touch-none place-items-center rounded text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing" aria-label={`Move ${label} widget`} title="Drag to move. Arrow keys move one cell; Shift+arrows resize." onClick={onSelect} onKeyDown={event => { const delta = arrows[event.key]; if (delta) { event.preventDefault(); onNudge(...delta, event.shiftKey); } }}><GripVertical className="size-4"/></button>
        <TileAction label="Configure widget data" hint="Data" icon={<Settings2 className="size-3.5"/>} onClick={() => onConfigure("data")}/>
        <TileAction label="Configure widget appearance" hint="Format" icon={<Paintbrush className="size-3.5"/>} onClick={() => onConfigure("format")}/>
        <TileAction label="Duplicate widget" hint="Duplicate" icon={<CopyPlus className="size-3.5"/>} onClick={onDuplicate}/>
        <TileAction label="Remove widget" hint="Remove" icon={<Trash2 className="size-3.5"/>} onClick={onRemove}/>
      </div>
    </>;
}
function TileAction({ label, hint, icon, onClick }: { label: string; hint: string; icon: ReactNode; onClick: () => void }) {
    return <Tooltip><TooltipTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-7" aria-label={label} onClick={onClick}>{icon}</Button></TooltipTrigger><TooltipContent>{hint}</TooltipContent></Tooltip>;
}
function CompactEditActions({ type, name, onConfigure }: { type: DashboardWidgetType; name: string; onConfigure: (tab: InspectorTab) => void }) {
    return <div role="toolbar" aria-label={`${name} widget actions`} className={cn("absolute bottom-1 z-30 flex rounded-md border bg-popover p-0.5 shadow-sm", actionsOnLeft.has(type) ? "left-1" : "right-1")}>
      <TileAction label="Configure widget data" hint="Data" icon={<Settings2 className="size-3.5"/>} onClick={() => onConfigure("data")}/>
      <TileAction label="Configure widget appearance" hint="Format" icon={<Paintbrush className="size-3.5"/>} onClick={() => onConfigure("format")}/>
    </div>;
}
/** These keep their own controls (pages, value mode) in the bottom right corner. */
const actionsOnLeft = new Set<DashboardWidgetType>(["data_grid", "feature_importance", "shap_summary", "confusion_matrix", "heatmap", "correlation_heatmap"]);
/** Reading tools for one widget; kept out of the way until the tile is hovered or focused. */
function WidgetViewActions({ widget, numericSources, onExpand }: { widget: DashboardWidget; numericSources: NumericWidgetSource[]; onExpand: () => void }) {
    const exportable = widget.sources.some(reference => numericSources.some(item => sourceKey(item) === sourceKey(reference) && item.points.length > 0)), name = widget.title || widgetLabel(widget.type);
    const download = () => { const csv = widgetCsv(widget, numericSources); if (csv) downloadCsv(name, csv); };
    return <div className={cn("absolute bottom-1 z-30 flex rounded-md border bg-popover p-0.5 opacity-0 shadow-sm transition-opacity focus-within:opacity-100 group-hover/tile:opacity-100 motion-reduce:transition-none", actionsOnLeft.has(widget.type) ? "left-1" : "right-1")}>
      {exportable && <TileAction label={`Export ${name} as CSV`} hint="Export CSV" icon={<Download className="size-3.5"/>} onClick={download}/>}
      <TileAction label={`Expand ${name}`} hint="Expand" icon={<Maximize2 className="size-3.5"/>} onClick={onExpand}/>
    </div>;
}
function DashboardWidgetView(props: ComponentProps<typeof LoadedDashboardWidget>) {
    const dashboardAppearance = useContext(DashboardAppearanceContext), appearance = props.widget.appearance, surface = paletteByRef(dashboardAppearance?.palette)?.surface;
    const style = { "--widget-bg": appearance?.background_color ?? surface?.card, "--widget-border": appearance?.border_color ?? surface?.border, "--widget-text": appearance?.text_color ?? surface?.text, "--widget-accent": appearance?.accent_color ?? effectiveColors(dashboardAppearance, appearance)[0] } as CSSProperties;
    return <div className="dashboard-widget-surface h-full min-h-0 min-w-0" data-widget-padding={appearance?.padding ?? "normal"} data-widget-border={appearance?.border_style ?? "subtle"} style={style}><Suspense fallback={<div role="status" aria-label="Loading widget" className="h-full min-h-16 rounded-md border bg-muted/30 motion-safe:animate-pulse"><span className="sr-only">Loading widget…</span></div>}><LoadedDashboardWidget {...props}/></Suspense></div>;
}

function LoadedDashboardWidget({ jobID, attemptID, widget, numericSources, sourceOptions, progress, matrices, distributions, markers, editing, onUpdate }: {
    jobID: string;
    attemptID: string;
    widget: DashboardWidget;
    numericSources: NumericWidgetSource[];
    sourceOptions: WidgetSourceOption[];
    progress?: ProgressState;
    matrices: MatrixObservation[];
    distributions: DistributionObservation[];
    markers: ChartMarker[];
    editing: boolean;
    onUpdate: (widget: DashboardWidget) => void;
}) {
    const dashboardAppearance = useContext(DashboardAppearanceContext);
    const source = widget.sources[0];
    const option = sourceOptions.find(item => source && item.kind === source.kind && item.name === source.name);
    const colors=effectiveColors(dashboardAppearance,widget.appearance),inheritedGradient=!widget.appearance?.gradient&&(widget.appearance?.palette||dashboardAppearance?.palette)&&supportsGradient(widget.type)?gradientFromColors(colors):undefined,effectiveAppearance=inheritedGradient?{schema_version:1 as const,...widget.appearance,gradient:inheritedGradient}:widget.appearance,resolvedWidget={...widget,appearance:{schema_version:1 as const,...effectiveAppearance,accent_color:effectiveAppearance?.accent_color??colors[0]}};
    if (option?.declared && option.observed === false)
        return <UnavailableWidget type={widget.type} title={widget.title} sourceKind={source?.kind} waiting phase={option.phase}/>;
    if (widget.type === "logs") {
        const streams = widget.sources.filter(item => item.kind === "log" && (item.name === "stdout" || item.name === "stderr")).map(item => item.name as StreamName);
        const logAppearance={schema_version:1 as const,...effectiveAppearance,series:{...effectiveAppearance?.series,"log:stdout":{...effectiveAppearance?.series?.["log:stdout"],color:effectiveAppearance?.series?.["log:stdout"]?.color??colors[0]},"log:stderr":{...effectiveAppearance?.series?.["log:stderr"],color:effectiveAppearance?.series?.["log:stderr"]?.color??colors[1]}}};
        return <LiveLogs jobId={jobID} attemptId={attemptID} streams={streams.length ? streams : ["stdout"]} embedded appearance={logAppearance} actions={!editing && <ConfigureWidget widget={widget} sources={sourceOptions} onUpdate={onUpdate}/>}/>;
    }
    if (widget.type === "data_grid" && source?.kind === "table")
        return <DataGridWidget jobID={jobID} attemptID={attemptID} widget={widget} onUpdate={onUpdate}/>;
    if ((widget.type === "roc_curve" || widget.type === "precision_recall_curve" || widget.type === "calibration_curve") && source?.kind === "table")
        return <EvaluationCurveWidget jobID={jobID} attemptID={attemptID} widget={widget} colors={colors}/>;
    if ((widget.type === "prediction_vs_actual" || widget.type === "residual_plot") && source?.kind === "table")
        return <RegressionDiagnosticsWidget jobID={jobID} attemptID={attemptID} widget={widget} colors={colors}/>;
    if (widget.type === "feature_importance" && source?.kind === "table")
        return <FeatureImportanceWidget jobID={jobID} attemptID={attemptID} widget={widget} colors={colors} onUpdate={onUpdate}/>;
    if (widget.type === "shap_summary" && source?.kind === "table")
        return <ShapSummaryWidget jobID={jobID} attemptID={attemptID} widget={widget} colors={colors} onUpdate={onUpdate}/>;
    if (widget.type === "partial_dependence" && source?.kind === "table")
        return <PartialDependenceWidget jobID={jobID} attemptID={attemptID} widget={resolvedWidget}/>;
    if ((widget.type === "embedding_scatter" || widget.type === "cluster_scatter") && source?.kind === "table")
        return <ProjectionScatterWidget jobID={jobID} attemptID={attemptID} widget={widget} colors={colors} onUpdate={onUpdate}/>;
    if ((widget.type === "bubble_chart" || widget.type === "parallel_coordinates" || widget.type === "pie_chart" || widget.type === "donut_chart" || widget.type === "treemap" || widget.type === "waterfall") && source?.kind === "table")
        return <TabularChartWidget jobID={jobID} attemptID={attemptID} widget={widget} colors={colors} onUpdate={onUpdate}/>;
    if (widget.type === "progress" && progress && hasProgress(progress))
        return <ProgressWidget state={progress} appearance={effectiveAppearance}/>;
    if (widget.type === "confusion_matrix" && source) {
        const matrix = matrices.find(item => item.name === source.name);
        if (matrix)
            return <ConfusionMatrixWidget matrix={matrix} initialMode={effectiveAppearance?.matrix_mode} appearance={effectiveAppearance}/>;
    }
    if ((widget.type === "heatmap" || widget.type === "correlation_heatmap") && source) {
        const matrix = matrices.find(item => item.name === source.name);
        if (matrix && (widget.type === "heatmap" && matrix.matrix_type === "heatmap" || widget.type === "correlation_heatmap" && matrix.matrix_type === "correlation"))
            return <HeatmapWidget matrix={matrix} correlation={widget.type === "correlation_heatmap"} appearance={effectiveAppearance}/>;
    }
    if (widget.type === "histogram" || widget.type === "boxplot" || widget.type === "violin") {
        const names = new Set(widget.sources.filter(item => item.kind === "distribution").map(item => item.name)), items = distributions.filter(item => names.has(item.name));
        if (items.length)
            return <DistributionWidget type={widget.type} title={widget.title} items={items} appearance={effectiveAppearance} colors={colors}/>;
    }
    const paletteActive=!!(widget.appearance?.accent_color||widget.appearance?.palette||dashboardAppearance?.palette),numeric = widget.sources.flatMap((reference, index) => { const item = numericSources.find(candidate => candidate.kind === reference.kind && candidate.name === reference.name); return item ? [{ ...item, id: sourceKey(item), role: reference.role, color: effectiveAppearance?.series?.[sourceKey(reference)]?.color ?? (paletteActive?colors[index % colors.length]:item.color??colors[index % colors.length]) }] : []; }), widgetMarkers = widget.sources.some(item => item.kind === "metric") ? markers : [];
    const waiting = !!option?.declared && !hasWidgetData(widget, numeric, progress, matrices);
    if (waiting)
        return <UnavailableWidget type={widget.type} title={widget.title} sourceKind={source?.kind} waiting phase={option?.phase}/>;
    if (numeric.length === 1 && (widget.type === "kpi" || widget.type === "gauge"))
        return <ScalarSummaryWidget widget={{...widget,appearance:effectiveAppearance}} source={numeric[0]}/>;
    if (numeric.length > 0 && widget.type === "anomaly_timeline")
        return <AnomalyTimeline widget={widget} series={numeric} markers={widgetMarkers}/>;
    if (numeric.length >= 3 && widget.type === "starplot")
        return <StarPlot title={widget.title} series={numeric} range={widget.time_range} appearance={widget.appearance}/>;
    if (numeric.length > 0 && (widget.type === "lineplot" || widget.type === "loss_curve" || widget.type === "learning_curve" || widget.type === "barplot" || widget.type === "area_chart" || widget.type === "stacked_bar")) {
        const semantic = widget.type === "loss_curve" || widget.type === "learning_curve", declaredAxis = semantic ? numeric.find(item => typeof item.metadata?.x_axis === "string")?.metadata?.x_axis : undefined, xAxis = declaredAxis === "time" ? "time" : semantic ? "step" : widget.x_axis, axisLabel = declaredAxis === "training_size" ? "Training size" : declaredAxis === "epoch" ? "Epoch" : declaredAxis === "step" ? "Step" : undefined, appearance = axisLabel ? { ...widget.appearance, schema_version: 1 as const, x_axis: { ...widget.appearance?.x_axis, label: axisLabel } } : widget.appearance;
        return <ObservationPlot type={widget.type === "loss_curve" || widget.type === "learning_curve" ? "lineplot" : widget.type} title={widget.title} series={numeric} xAxis={xAxis} markers={widgetMarkers} range={widget.time_range} appearance={appearance}/>;
    }
    if (numeric.length >= 2 && widget.type === "scatterplot") {
        const x = numeric.find(item => item.role === "x") ?? numeric[0], y = numeric.find(item => item.role === "y") ?? numeric[1];
        return <ObservationPlot type="scatterplot" title={widget.title} series={[x, y]} markers={widgetMarkers} range={widget.time_range} appearance={widget.appearance}/>;
    }
    return <UnavailableWidget type={widget.type} title={widget.title} sourceKind={source?.kind}/>;
}
function AnomalyTimeline({ widget, series, markers }: {
    widget: DashboardWidget;
    series: Array<NumericWidgetSource & {
        id: string;
    }>;
    markers: ChartMarker[];
}) {
    const isThreshold = (item: NumericWidgetSource) => item.tags?.includes("metric:anomaly_threshold") || item.metadata?.anomaly_role === "threshold", isDetection = (item: NumericWidgetSource) => item.tags?.includes("metric:anomaly_detection") || item.metadata?.anomaly_role === "detection", scores = series.filter(item => !isThreshold(item) && !isDetection(item)), thresholds = series.filter(isThreshold), detections = series.filter(isDetection);
    const expanded = thresholds.map(item => { if (item.points.length !== 1 || scores.every(score => score.points.length === 0))
        return item; const scorePoints = scores.flatMap(score => score.points).sort((a, b) => a.timestamp - b.timestamp), first = scorePoints[0], last = scorePoints[scorePoints.length - 1], point = item.points[0]; return { ...item, points: [{ ...point, timestamp: first.timestamp, step: first.step }, { ...point, timestamp: last.timestamp, step: last.step }] }; }), detectionMarkers = detections.flatMap(item => item.points.filter(point => point.value !== 0).map((point, index) => ({ id: `anomaly:${item.id}:${point.timestamp}:${index}`, timestamp: point.timestamp, step: point.step, label: `Anomaly detected · ${item.title}` })));
    return <ObservationPlot type="lineplot" title={widget.title} series={[...scores, ...expanded]} xAxis={widget.x_axis} markers={[...markers, ...detectionMarkers]} range={widget.time_range} appearance={widget.appearance}/>;
}
function ConfigureWidget({ widget, sources, onUpdate }: {
    widget: DashboardWidget;
    sources: WidgetSourceOption[];
    onUpdate: (widget: DashboardWidget) => void;
}) {
    const [open, setOpen] = useState(false), [draft, setDraft] = useState(widget);
    useEffect(() => { if (open) setDraft(widget); }, [open, widget]);
    const problem = widgetDataProblem(draft, sources);
    return <Dialog open={open} onOpenChange={setOpen}><Tooltip><TooltipTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-5" aria-label="Configure widget data" onClick={() => setOpen(true)}><Settings2 className="size-3.5"/></Button></TooltipTrigger><TooltipContent>Configure data</TooltipContent></Tooltip><DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>Data · {widgetLabel(widget.type)}</DialogTitle><DialogDescription>Choose only the observations represented by this widget.</DialogDescription></DialogHeader>
    <WidgetDataEditor draft={draft} sources={sources} onChange={setDraft}/>
    {problem && <p role="alert" className="text-xs text-destructive">{problem}</p>}<DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={!!problem} onClick={() => { onUpdate(draft); setOpen(false); }}>Apply</Button></DialogFooter></DialogContent></Dialog>;
}
function EmptyDashboard({ editing }: { editing: boolean }) {
    return <div className="grid h-full min-h-0 place-items-center rounded-md border border-dashed"><div className="max-w-sm px-6 text-center"><LayoutDashboard className="mx-auto mb-3 size-7 text-muted-foreground" aria-hidden/><h3 className="text-sm font-medium">No dashboard widgets</h3><p className="mt-1 text-sm text-muted-foreground">{editing ? "Choose a widget from the library, or drag one here." : "Edit the dashboard to add widgets."}</p></div></div>;
}
function UnavailableWidget({ type, title, sourceKind, waiting = false, phase }: {
    type: DashboardWidgetType;
    title?: string;
    sourceKind?: DashboardSourceKind;
    waiting?: boolean;
    phase?: string;
}) { return <section className="flex h-full min-h-0 flex-col rounded-md border bg-card p-3"><h3 className="truncate text-sm font-medium">{title || widgetLabel(type)}</h3><div className="grid flex-1 place-items-center px-6 text-center"><div><p className="text-sm text-muted-foreground">{waiting ? "Waiting for data" : sourceKind ? "The selected source is no longer available for this attempt." : "No compatible data has been reported yet."}</p>{waiting && phase && <p className="mt-1 text-xs text-muted-foreground">Phase: {phase}</p>}</div></div></section>; }
function sourceDescription(widget: DashboardWidget) { if (!widget.sources.length)
    return "No data source"; return widget.sources.map(source => `${source.role ? `${source.role}: ` : ""}${source.kind} / ${source.name}`).join(" · "); }
function hasProgress(progress?: ProgressState) { return !!progress && (progress.global_progress != null || progress.simple != null || progress.current != null || (progress.milestones?.length ?? 0) > 0); }
function hasWidgetData(widget: DashboardWidget, numeric: NumericWidgetSource[], progress: ProgressState | undefined, matrices: MatrixObservation[]) { if (widget.type === "progress")
    return hasProgress(progress); if (widget.type === "confusion_matrix" || widget.type === "heatmap" || widget.type === "correlation_heatmap")
    return matrices.some(item => widget.sources.some(source => source.kind === "matrix" && source.name === item.name)); return numeric.some(item => item.points.length > 0); }
function matrixSubtype(subtype?: string, tags?: string[]) { if (subtype)
    return subtype; if (tags?.includes("matrix:correlation"))
    return "correlation"; if (tags?.includes("matrix:heatmap"))
    return "heatmap"; return "confusion_matrix"; }
