import { DashboardSkeleton, ChartSkeleton } from "@/components/skeletons";
import { Dialog, DialogContent } from "@/components/motion-primitives/dialog";
import { DashboardDnd, useDropTarget, type AppearanceDrag, type DashboardDrag, type DashboardDragHandlers, type DropTarget } from "@/components/dashboard-dnd";
import { EmptyState } from "@/components/empty-state";
import { ErrorBoundary } from "@/components/error-boundary";
import { DashboardGrid, dashboardCellAt } from "@/components/dashboard-grid";
import { useMotionPreference } from "@/lib/motion";
import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { AlignVerticalJustifyStart, CopyPlus, Download, FunnelX, GripVertical, LayoutDashboard, Maximize2, PaintBucket, Paintbrush, Redo2, Settings2, Trash2, TriangleAlert, Undo2 } from "lucide-react";
import { ConfusionMatrixWidget } from "@/components/confusion-matrix-widget";
import { DataGridWidget } from "@/components/data-grid-widget";
import type { StreamName } from "@/components/live-logs";
import { ProgressWidget } from "@/components/progress-widget";
import { SlicerWidget } from "@/components/slicer-widget";
import { ScalarSummaryWidget } from "@/components/scalar-summary-widget";
import { type ChartMarker } from "@/lib/series";
import { WidgetDataEditor, sourceKey, temporalWidget, widgetDataProblem, widgetSourceOptions, type NumericWidgetSource, type WidgetSourceOption } from "@/components/widget-data-editor";
import { InspectorTabs, WidgetInspector, appearancePreview, applyAppearance, widgetLabel, type InspectorTab } from "@/components/widget-inspector";
import { WidgetLibrary } from "@/components/widget-library";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { arrangeDashboardWidgets, duplicateDashboardWidget, insertDashboardWidget, tidyDashboardWidgets } from "@/lib/dashboard-arrange";
import { layoutToDashboardWidgets } from "@/lib/dashboard-layout";
import { createDashboardWidget, defaultDashboardWidgets, maxDashboardWidgets, restoreDashboardWidgets, type DashboardAppearance, type DashboardSourceKind, type DashboardSources, type DashboardWidget, type DashboardWidgetType } from "@/lib/dashboard-widgets";
import { effectiveColors, gradientFromColors, paletteByRef, supportsGradient } from "@/lib/dashboard-palettes";
import { DashboardFilterBar } from "@/components/dashboard-filter-bar";
import type { PlotInteraction } from "@/components/observation-plot";
import { filterNumericSources, matrixSelection, narrowMatrix, removeFilter, setFilter, toggleFilterValue, widgetIsFiltered, type DashboardFilter } from "@/lib/dashboard-filters";
import { DashboardFilters, loadedTableColumns, useDashboardFilters, type DashboardFilterContext } from "@/lib/use-dashboard-filters";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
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
const noFilters: DashboardFilter[] = [];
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
    const [drag, setDrag] = useState<DashboardDrag>(), [paintTarget, setPaintTarget] = useState<DropTarget>();
    const [timeRange, setTimeRange] = useState<TimeRange>(), [expandedID, setExpandedID] = useState("");
    const [filters, setFilters] = useState<DashboardFilter[]>([]);
    // Another attempt has other values and steps, so nothing selected before applies to it.
    useEffect(() => setFilters([]), [attemptID]);
    const filtering = !editMode && !embedded, activeFilters = filtering ? filters : noFilters;
    const filterContext = useMemo<DashboardFilterContext>(() => ({ jobID, attemptID, filters, enabled: filtering, set: next => setFilters(current => setFilter(current, next)), toggle: (target, value, additive) => setFilters(current => toggleFilterValue(current, target, value, additive)), clear: target => setFilters(current => removeFilter(current, target)) }), [jobID, attemptID, filters, filtering]);
    const section = useRef<HTMLElement>(null), initialized = useRef(""), appliedReplacement = useRef(""), hydrating = useRef(false), observedWidgets = useRef(widgets), incoming = useRef<DashboardWidget | undefined>(undefined);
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
    /** Says so instead of letting the save fail later. */
    const full = () => { if (widgets.length < maxDashboardWidgets) return false; toast.error(`A dashboard holds up to ${maxDashboardWidgets} widgets`, { description: "Remove one, or continue in another dashboard." }); return true; };
    const add = (type: DashboardWidgetType) => { if (full()) return; const item = createDashboardWidget(type, sources); commit(insertDashboardWidget(widgets, item)); reveal(item.id); };
    const duplicate = (id: string) => { if (full()) return; const copyID = createDashboardWidget("kpi", sources).id; commit(duplicateDashboardWidget(widgets, id, copyID)); reveal(copyID); };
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

    const finishDrag = () => { setPreview(null); setDragging(""); setDrag(undefined); setPaintTarget(undefined); incoming.current = undefined; };
    const dragHandlers: DashboardDragHandlers = {
        onStart: next => {
            setDrag(next);
            if (next.kind === "widget") { incoming.current = createDashboardWidget(next.type, sources); setDragging(incoming.current.id); }
        },
        onMove: (_drag, target, point) => {
            if (!incoming.current) { setPaintTarget(target); return; }
            const grid = section.current?.querySelector("[data-dashboard-grid]"), next = target && grid ? insertDashboardWidget(widgets, incoming.current, dashboardCellAt(grid, point.x, point.y)) : null;
            setPreview(current => next && sameLayout(current, next) ? current : next);
        },
        onDrop: (dropped, target) => {
            const added = incoming.current, widget = widgets.find(item => item.id === target?.widgetID);
            if (target && added && !full()) { commit(preview ?? insertDashboardWidget(widgets, added)); setSelectedID(added.id); }
            else if (added) { /* Dropped outside, or no room for it. */ }
            else if (target && dropped.kind === "dashboard") changeAppearance({ schema_version: 1, palette: { id: dropped.value, version: 1 } });
            else if (widget && dropped.kind !== "widget" && dropped.kind !== "dashboard") update(target?.seriesKey ? withSeriesColor(widget, target.seriesKey, dropped.kind === "clear" ? undefined : dropped.kind === "color" ? dropped.value : paletteByRef({ id: dropped.value, version: 1 })?.colors[0]) : applyAppearance(widget, dropped));
            finishDrag();
        },
        onCancel: finishDrag,
    };
    const appearanceDrag = drag && drag.kind !== "widget" ? drag : undefined;

    const temporal = widgets.some(item => temporalWidget(item.type));
    const view = (widget: DashboardWidget) => <DashboardWidgetView jobID={jobID} attemptID={attemptID} widget={!editMode && timeRange && temporalWidget(widget.type) ? { ...widget, time_range: timeRange } : widget} numericSources={numericSources} sourceOptions={sourceOptions} progress={progress} matrices={matrices} distributions={distributions} markers={markers} editing={editMode} onUpdate={next => update(timeRange && temporalWidget(widget.type) ? { ...next, time_range: next.time_range === timeRange ? widget.time_range : next.time_range } : next)}/>;
    const canvasStyle: CSSProperties = { background: paintTarget && appearanceDrag?.kind === "dashboard" ? appearancePreview(appearanceDrag) : paletteByRef(dashboardAppearance?.palette)?.surface?.background };
    return <DashboardAppearanceContext.Provider value={dashboardAppearance}><DashboardFilters.Provider value={filterContext}><DashboardDnd drag={drag} {...dragHandlers}><section ref={section} aria-label="Metrics dashboard" className="relative flex h-full min-h-0 flex-col">
    {requestedEditMode && !wideEditor && <p role="status" className="mx-2 mb-2 shrink-0 rounded border bg-background p-2 text-xs shadow">Layout editing is available on screens at least 1280px wide. Here you can change what each widget shows and how it looks.</p>}
    {!ready ? <DashboardSkeleton/> : <>
      {editMode ? <div role="toolbar" aria-label="Dashboard editing" className="flex h-10 shrink-0 items-center gap-1 border-b px-1.5">
          <ToolbarButton label="Undo" hint="Undo (Ctrl+Z)" icon={<Undo2 className="size-4"/>} disabled={!history.canUndo} onClick={undo}/>
          <ToolbarButton label="Redo" hint="Redo (Ctrl+Y)" icon={<Redo2 className="size-4"/>} disabled={!history.canRedo} onClick={redo}/>
          <span className="mx-1 h-5 w-px bg-border" aria-hidden/>
          <ToolbarButton label="Close gaps" hint="Move widgets up to close empty rows" icon={<AlignVerticalJustifyStart className="size-4"/>} disabled={!widgets.length} onClick={() => commit(tidyDashboardWidgets(widgets))}/>
          <p className="ml-2 truncate text-xs text-muted-foreground">{selected ? "Ctrl+D duplicates, Delete removes, Esc clears the selection." : "Drag widgets to arrange them. Changes are saved automatically."}</p>
        </div>
        : temporal && !embedded && <div role="group" aria-label="Dashboard time range" className="mb-1.5 flex shrink-0 flex-wrap items-center gap-0.5">{([undefined, "1h", "6h", "24h", "7d", "all"] as const).map(value => <button type="button" key={value ?? "saved"} aria-pressed={timeRange === value} title={value ? undefined : "Use the range saved in each widget"} onClick={() => setTimeRange(value)} className={cn("h-7 rounded-md px-2.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring", timeRange === value ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground")}>{value === undefined ? "As saved" : value === "all" ? "All" : `Last ${value}`}</button>)}</div>}
      {filtering && <DashboardFilterBar filters={filters} onClear={filterContext.clear} onClearAll={() => setFilters([])}/>}
      <div className="flex min-h-0 flex-1 overflow-hidden bg-background">
      {editMode && <WidgetLibrary open={libraryOpen} onToggle={() => setLibraryOpen(value => !value)} hasData={hasData} onAdd={add}/>}
      <DashboardCanvas className={cn("relative min-w-0 flex-1 overflow-auto", editMode && "dashboard-canvas-grid p-2")} style={canvasStyle} onClick={event => { if (editMode && !(event.target as Element).closest("[data-widget-id]")) setSelectedID(""); }}>
        {editMode && dragging && <div className="pointer-events-none absolute inset-1 rounded-md border-2 border-dashed border-primary/50" aria-hidden/>}
        {ordered.length === 0 && <div className="absolute inset-2"><EmptyDashboard editing={editMode}/></div>}
        <DashboardGrid widgets={displayed} editing={editMode} direct={Boolean(dragging) || resizing} reduced={reduced}
          onDragStart={id => { setDragging(id); setSelectedID(id); }} onDragStop={layout => { commitLayout(layout); finishDrag(); }}
          onResizeStart={id => { setResizing(true); setSelectedID(id); }} onResize={layout => setResizePreview(layoutToDashboardWidgets(layout, widgets))} onResizeStop={layout => { commitLayout(layout); setResizePreview(null); setResizing(false); }}>
          {ordered.map(widget => {
            const warning = sourceWarnings.find(item => item.widgetID === widget.id || widget.sources.some(source => item.source === `${source.kind}:${source.name}`));
            return <div key={widget.id} data-widget-id={widget.id} data-widget-type={widget.type} data-position={`${widget.position.x},${widget.position.y}`} data-size={`${widget.size.columns}x${widget.size.rows}`} data-layout-motion={editMode && !reduced && !dragging && !resizing ? "enabled" : "disabled"} className={cn("group/tile relative min-h-0 min-w-0", editMode && selectedID === widget.id && "z-10")}>
              {warning && <span role="note" title={warning.message} className="absolute right-0 top-0 z-40 grid size-4 place-items-center rounded-bl-md rounded-tr-md bg-amber-500/20 text-amber-600 dark:text-amber-300"><TriangleAlert className="size-3"/><span className="sr-only">Export note: {warning.message}</span></span>}
              {editMode ? <EditWidgetShell widget={widget} selected={selectedID === widget.id} appearanceDrag={appearanceDrag} paintTarget={paintTarget}
                  onSelect={() => setSelectedID(widget.id)} onConfigure={tab => configure(widget.id, tab)} onDuplicate={() => duplicate(widget.id)} onRemove={() => remove(widget.id)}
                  onNudge={(dx, dy, resize) => { const next = arrangeDashboardWidgets(widgets, widget.id, resize ? { w: Math.min(12 - widget.position.x, widget.size.columns + dx), h: widget.size.rows + dy } : { x: widget.position.x + dx, y: widget.position.y + dy }); if (!sameLayout(widgets, next)) commit(next, `nudge:${widget.id}`); }}>{view(widget)}</EditWidgetShell>
                : <>{view(widget)}{compactEdit ? <CompactEditActions type={widget.type} name={widget.title || widgetLabel(widget.type)} onConfigure={tab => { setInspectorTab(tab); setConfiguringID(widget.id); }}/> : !embedded && <WidgetViewActions widget={timeRange && temporalWidget(widget.type) ? { ...widget, time_range: timeRange } : widget} numericSources={numericSources} filters={activeFilters} onExpand={() => setExpandedID(widget.id)}/>}{activeFilters.length > 0 && widget.type !== "slicer" && <UnfilteredNote jobID={jobID} attemptID={attemptID} widget={widget} numericSources={numericSources} matrices={matrices} filters={activeFilters}/>}</>}
            </div>;
          })}
        </DashboardGrid>
      </DashboardCanvas>
      {editMode && <WidgetInspector open={inspectorOpen} onToggle={() => setInspectorOpen(value => !value)} tab={inspectorTab} onTabChange={setInspectorTab} widget={selected} sources={sourceOptions} dashboardSources={sources} onUpdate={update} dashboardAppearance={dashboardAppearance} onDashboardAppearanceChange={changeAppearance}/>}
    </div></>}
    <Dialog open={!!configuring} onOpenChange={open => { if (!open) setConfiguringID(""); }}><DialogContent className="flex h-[85dvh] max-w-lg flex-col p-0">{configuring && <><DialogHeader className="shrink-0 px-4 pr-10 pt-4"><DialogTitle>Settings · {configuring.title || widgetLabel(configuring.type)}</DialogTitle><DialogDescription>Changes are saved automatically.</DialogDescription></DialogHeader><InspectorTabs tab={inspectorTab} onTabChange={setInspectorTab} widget={configuring} sources={sourceOptions} dashboardSources={sources} onUpdate={update} dashboardAppearance={dashboardAppearance} onDashboardAppearanceChange={changeAppearance}/></>}</DialogContent></Dialog>
    <Dialog open={!!expanded} onOpenChange={open => { if (!open) setExpandedID(""); }}><DialogContent className="flex h-[92dvh] max-w-[96vw] flex-col">{expanded && <><DialogHeader className="shrink-0 pr-8"><DialogTitle>{expanded.title || widgetLabel(expanded.type)}</DialogTitle><DialogDescription className="truncate">{sourceDescription(expanded)}</DialogDescription></DialogHeader><div className="min-h-0 flex-1">{view(expanded)}</div></>}</DialogContent></Dialog>
  </section></DashboardDnd></DashboardFilters.Provider></DashboardAppearanceContext.Provider>;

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

function DashboardCanvas(props: ComponentProps<"div">) {
    return <div ref={useDropTarget({}, "the dashboard")} data-dashboard-canvas {...props}/>;
}
function SeriesTarget({ widgetID, seriesKey, name, color, active }: { widgetID: string; seriesKey: string; name: string; color?: string; active?: AppearanceDrag }) {
    return <span ref={useDropTarget({ widgetID, seriesKey }, `series ${name}`)} data-series-target data-paint-preview={active ? "series" : undefined} className="flex max-w-48 items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs shadow-sm" style={active ? { background: appearancePreview(active) } : undefined}>
      <i className="size-2 shrink-0 rounded-full" style={{ background: color ?? "var(--muted-foreground)" }}/><span className="truncate">{name}</span></span>;
}

/** Live preview under a selection layer: grab it anywhere, act on it from its toolbar. */
function EditWidgetShell({ widget, selected, appearanceDrag, paintTarget, children, onSelect, onNudge, onConfigure, onDuplicate, onRemove }: {
    widget: DashboardWidget;
    selected: boolean;
    appearanceDrag?: AppearanceDrag;
    paintTarget?: DropTarget;
    children: ReactNode;
    onSelect: () => void;
    onNudge: (dx: number, dy: number, resize: boolean) => void;
    onConfigure: (tab: InspectorTab) => void;
    onDuplicate: () => void;
    onRemove: () => void;
}) {
    const label = widgetLabel(widget.type), arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const surface = useDropTarget({ widgetID: widget.id }, widget.title || label);
    const painting = appearanceDrag && appearanceDrag.kind !== "dashboard", target = painting && paintTarget?.widgetID === widget.id ? paintTarget : undefined;
    return <>
      <div inert className="pointer-events-none h-full select-none">{children}</div>
      <div ref={surface} data-widget-surface className={cn("dashboard-drag-handle absolute inset-0 z-20 cursor-grab touch-none rounded-md ring-inset active:cursor-grabbing", selected ? "ring-2 ring-primary" : "ring-primary/40 hover:ring-1 group-focus-within/tile:ring-1")} onClick={onSelect} onDoubleClick={() => onConfigure("data")}/>
      {target && !target.seriesKey && <div data-paint-preview="widget" className="pointer-events-none absolute inset-0 z-30 grid place-items-center rounded-md border-2 border-current" style={{ background: appearancePreview(appearanceDrag!) }}><span className="rounded-full bg-background/85 p-2 shadow"><PaintBucket className="size-5"/></span></div>}
      {painting && widget.sources.length > 0 && <div className="pointer-events-none absolute inset-x-2 bottom-2 z-40 flex flex-wrap justify-center gap-1.5">{widget.sources.map(source => { const key = sourceKey(source), active = target?.seriesKey === key; return <SeriesTarget key={`${key}:${source.role ?? ""}`} widgetID={widget.id} seriesKey={key} name={source.name} color={widget.appearance?.series?.[key]?.color} active={active ? appearanceDrag : undefined}/>; })}</div>}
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
function WidgetViewActions({ widget, numericSources, filters, onExpand }: { widget: DashboardWidget; numericSources: NumericWidgetSource[]; filters: DashboardFilter[]; onExpand: () => void }) {
    const exportable = widget.sources.some(reference => numericSources.some(item => sourceKey(item) === sourceKey(reference) && item.points.length > 0)), name = widget.title || widgetLabel(widget.type);
    const download = () => { const own = numericSources.filter(item => widget.sources.some(reference => sourceKey(reference) === sourceKey(item))), shown = filterNumericSources(widget, own, filters), csv = widgetCsv({ ...widget, time_range: shown.range }, shown.sources); if (csv) downloadCsv(name, csv); };
    return <div className={cn("absolute bottom-1 z-30 flex rounded-md border bg-popover p-0.5 opacity-0 shadow-sm transition-opacity focus-within:opacity-100 group-hover/tile:opacity-100 motion-reduce:transition-none", actionsOnLeft.has(widget.type) ? "left-1" : "right-1")}>
      {exportable && <TileAction label={`Export ${name} as CSV`} hint="Export CSV" icon={<Download className="size-3.5"/>} onClick={download}/>}
      <TileAction label={`Expand ${name}`} hint="Expand" icon={<Maximize2 className="size-3.5"/>} onClick={onExpand}/>
    </div>;
}
/** Says so when no active filter reaches a widget, instead of leaving it looking filtered. */
function UnfilteredNote({ jobID, attemptID, widget, numericSources, matrices, filters }: { jobID: string; attemptID: string; widget: DashboardWidget; numericSources: NumericWidgetSource[]; matrices: MatrixObservation[]; filters: DashboardFilter[] }) {
    const table = widget.sources.find(item => item.kind === "table");
    if (table) return <UnfilteredTableNote jobID={jobID} attemptID={attemptID} name={table.name} widget={widget} filters={filters}/>;
    return widgetIsFiltered(widget, numericSources, undefined, filters, matrices.find(item => item.name === widget.sources[0]?.name)) ? null : <UnfilteredMark/>;
}
function UnfilteredTableNote({ jobID, attemptID, name, widget, filters }: { jobID: string; attemptID: string; name: string; widget: DashboardWidget; filters: DashboardFilter[] }) {
    return widgetIsFiltered(widget, [], loadedTableColumns(useQueryClient(), jobID, attemptID, name), filters) ? null : <UnfilteredMark/>;
}
function UnfilteredMark() {
    return <span role="note" data-unfiltered title="The active filters do not apply to this widget." className="absolute right-1 top-1 z-30 grid size-5 place-items-center rounded bg-card/90 text-muted-foreground"><FunnelX className="size-3.5" aria-hidden/><span className="sr-only">The active filters do not apply to this widget.</span></span>;
}
function DashboardWidgetView(props: ComponentProps<typeof LoadedDashboardWidget>) {
    const dashboardAppearance = useContext(DashboardAppearanceContext), appearance = props.widget.appearance, surface = paletteByRef(dashboardAppearance?.palette)?.surface;
    const style = { "--widget-bg": appearance?.background_color ?? surface?.card, "--widget-border": appearance?.border_color ?? surface?.border, "--widget-text": appearance?.text_color ?? surface?.text, "--widget-accent": appearance?.accent_color ?? effectiveColors(dashboardAppearance, appearance)[0] } as CSSProperties;
    return <div className="dashboard-widget-surface h-full min-h-0 min-w-0" data-widget-padding={appearance?.padding ?? "normal"} data-widget-border={appearance?.border_style ?? "subtle"} style={style}><ErrorBoundary title="This widget could not be drawn" resetKey={props.widget} className="h-full overflow-hidden rounded-md border"><Suspense fallback={<ChartSkeleton label="Loading widget"/>}><LoadedDashboardWidget {...props}/></Suspense></ErrorBoundary></div>;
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
    const shared = useDashboardFilters(), source = widget.sources[0];
    const option = sourceOptions.find(item => source && item.kind === source.kind && item.name === source.name);
    const colors=effectiveColors(dashboardAppearance,widget.appearance),inheritedGradient=!widget.appearance?.gradient&&(widget.appearance?.palette||dashboardAppearance?.palette)&&supportsGradient(widget.type)?gradientFromColors(colors):undefined,effectiveAppearance=inheritedGradient?{schema_version:1 as const,...widget.appearance,gradient:inheritedGradient}:widget.appearance,resolvedWidget={...widget,appearance:{schema_version:1 as const,...effectiveAppearance,accent_color:effectiveAppearance?.accent_color??colors[0]}};
    if (option?.declared && option.observed === false)
        return <UnavailableWidget type={widget.type} title={widget.title} sourceKind={source?.kind} waiting phase={option.phase}/>;
    if (widget.type === "logs") {
        const streams = widget.sources.filter(item => item.kind === "log" && (item.name === "stdout" || item.name === "stderr")).map(item => item.name as StreamName);
        const logAppearance={schema_version:1 as const,...effectiveAppearance,series:{...effectiveAppearance?.series,"log:stdout":{...effectiveAppearance?.series?.["log:stdout"],color:effectiveAppearance?.series?.["log:stdout"]?.color??colors[0]},"log:stderr":{...effectiveAppearance?.series?.["log:stderr"],color:effectiveAppearance?.series?.["log:stderr"]?.color??colors[1]}}};
        return <LiveLogs jobId={jobID} attemptId={attemptID} streams={streams.length ? streams : ["stdout"]} embedded appearance={logAppearance} actions={!editing && <ConfigureWidget widget={widget} sources={sourceOptions} onUpdate={onUpdate}/>}/>;
    }
    if (widget.type === "slicer")
        return <SlicerWidget jobID={jobID} attemptID={attemptID} widget={widget} numericSources={numericSources}/>;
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
            return <ConfusionMatrixWidget matrix={matrix} selection={matrixSelection(widget, matrix, shared?.filters ?? noFilters)} initialMode={effectiveAppearance?.matrix_mode} appearance={effectiveAppearance}/>;
    }
    if ((widget.type === "heatmap" || widget.type === "correlation_heatmap") && source) {
        const matrix = matrices.find(item => item.name === source.name);
        if (matrix && (widget.type === "heatmap" && matrix.matrix_type === "heatmap" || widget.type === "correlation_heatmap" && matrix.matrix_type === "correlation"))
            return <HeatmapWidget matrix={narrowMatrix(matrix, matrixSelection(widget, matrix, shared?.filters ?? noFilters))} correlation={widget.type === "correlation_heatmap"} appearance={effectiveAppearance}/>;
    }
    if (widget.type === "histogram" || widget.type === "boxplot" || widget.type === "violin") {
        const names = new Set(widget.sources.filter(item => item.kind === "distribution").map(item => item.name)), items = distributions.filter(item => names.has(item.name));
        if (items.length)
            return <DistributionWidget type={widget.type} title={widget.title} items={items} appearance={effectiveAppearance} colors={colors}/>;
    }
    const paletteActive=!!(widget.appearance?.accent_color||widget.appearance?.palette||dashboardAppearance?.palette),selectedNumeric = widget.sources.flatMap((reference, index) => { const item = numericSources.find(candidate => candidate.kind === reference.kind && candidate.name === reference.name); return item ? [{ ...item, id: sourceKey(item), role: reference.role, color: effectiveAppearance?.series?.[sourceKey(reference)]?.color ?? (paletteActive?colors[index % colors.length]:item.color??colors[index % colors.length]) }] : []; }), widgetMarkers = widget.sources.some(item => item.kind === "metric") ? markers : [], { sources: numeric, range } = filterNumericSources(widget, selectedNumeric, shared?.filters ?? noFilters), interaction = shared && plotInteraction(widget.id, shared);
    const waiting = !!option?.declared && !hasWidgetData(widget, selectedNumeric, progress, matrices);
    if (waiting)
        return <UnavailableWidget type={widget.type} title={widget.title} sourceKind={source?.kind} waiting phase={option?.phase}/>;
    if (numeric.length === 1 && (widget.type === "kpi" || widget.type === "gauge"))
        return <ScalarSummaryWidget widget={{...widget,appearance:effectiveAppearance}} source={numeric[0]}/>;
    if (numeric.length > 0 && widget.type === "anomaly_timeline")
        return <AnomalyTimeline widget={{ ...widget, time_range: range }} series={numeric} markers={widgetMarkers} interaction={interaction}/>;
    if (numeric.length >= 3 && widget.type === "starplot")
        return <StarPlot title={widget.title} series={numeric} range={range} appearance={widget.appearance}/>;
    if (numeric.length > 0 && (widget.type === "lineplot" || widget.type === "loss_curve" || widget.type === "learning_curve" || widget.type === "barplot" || widget.type === "area_chart" || widget.type === "stacked_bar")) {
        const semantic = widget.type === "loss_curve" || widget.type === "learning_curve", declaredAxis = semantic ? numeric.find(item => typeof item.metadata?.x_axis === "string")?.metadata?.x_axis : undefined, xAxis = declaredAxis === "time" ? "time" : semantic ? "step" : widget.x_axis, axisLabel = declaredAxis === "training_size" ? "Training size" : declaredAxis === "epoch" ? "Epoch" : declaredAxis === "step" ? "Step" : undefined, appearance = axisLabel ? { ...widget.appearance, schema_version: 1 as const, x_axis: { ...widget.appearance?.x_axis, label: axisLabel } } : widget.appearance;
        return <ObservationPlot type={widget.type === "loss_curve" || widget.type === "learning_curve" ? "lineplot" : widget.type} title={widget.title} series={numeric} xAxis={xAxis} markers={widgetMarkers} range={range} appearance={appearance} interaction={interaction}/>;
    }
    if (numeric.length >= 2 && widget.type === "scatterplot") {
        const x = numeric.find(item => item.role === "x") ?? numeric[0], y = numeric.find(item => item.role === "y") ?? numeric[1];
        return <ObservationPlot type="scatterplot" title={widget.title} series={[x, y]} markers={widgetMarkers} range={range} appearance={widget.appearance}/>;
    }
    return <UnavailableWidget type={widget.type} title={widget.title} sourceKind={source?.kind}/>;
}
function AnomalyTimeline({ widget, series, markers, interaction }: {
    widget: DashboardWidget;
    series: Array<NumericWidgetSource & {
        id: string;
    }>;
    markers: ChartMarker[];
    interaction?: PlotInteraction;
}) {
    const isThreshold = (item: NumericWidgetSource) => item.tags?.includes("metric:anomaly_threshold") || item.metadata?.anomaly_role === "threshold", isDetection = (item: NumericWidgetSource) => item.tags?.includes("metric:anomaly_detection") || item.metadata?.anomaly_role === "detection", scores = series.filter(item => !isThreshold(item) && !isDetection(item)), thresholds = series.filter(isThreshold), detections = series.filter(isDetection);
    const expanded = thresholds.map(item => { if (item.points.length !== 1 || scores.every(score => score.points.length === 0))
        return item; const scorePoints = scores.flatMap(score => score.points).sort((a, b) => a.timestamp - b.timestamp), first = scorePoints[0], last = scorePoints[scorePoints.length - 1], point = item.points[0]; return { ...item, points: [{ ...point, timestamp: first.timestamp, step: first.step }, { ...point, timestamp: last.timestamp, step: last.step }] }; }), detectionMarkers = detections.flatMap(item => item.points.filter(point => point.value !== 0).map((point, index) => ({ id: `anomaly:${item.id}:${point.timestamp}:${index}`, timestamp: point.timestamp, step: point.step, label: `Anomaly detected · ${item.title}` })));
    return <ObservationPlot type="lineplot" title={widget.title} series={[...scores, ...expanded]} xAxis={widget.x_axis} markers={[...markers, ...detectionMarkers]} range={widget.time_range} appearance={widget.appearance} interaction={interaction}/>;
}
function plotInteraction(widgetID: string, { filters, set, toggle }: DashboardFilterContext): PlotInteraction {
    const own = filters.find(item => item.origin === widgetID && (item.scope === "step" || item.scope === "time")), series = filters.find(item => item.scope === "series");
    return {
        selectedSeries: series && new Set(series.values), onSeriesSelect: (id, additive) => toggle({ scope: "series", field: "", origin: widgetID }, id, additive),
        window: own && { min: own.min, max: own.max }, onWindow: (axis, min, max) => set({ scope: axis, field: "", origin: widgetID, min, max }),
    };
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
    return <EmptyState icon={LayoutDashboard} title="No dashboard widgets" description={editing ? "Choose a widget from the library, or drag one here." : "Edit the dashboard to add widgets."} className="h-full min-h-0 rounded-md border border-dashed"/>;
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
