import { useEffect, useRef, useState, type DragEvent, type ReactNode, type SetStateAction } from "react";
import { ChevronLeft, ChevronRight, Eraser, MousePointerClick, PaintBucket } from "lucide-react";
import { WidgetAppearanceEditor } from "@/components/widget-appearance-editor";
import { WidgetDataEditor, sourceKey, widgetDataProblem, widgetSourceOptions, type WidgetSourceOption } from "@/components/widget-data-editor";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { dashboardPalettes, gradientFromColor, gradientFromColors, paletteByRef, quickColors, supportsGradient } from "@/lib/dashboard-palettes";
import { changeDashboardWidgetType, compatibleSourceKinds, widgetCatalog, type DashboardAppearance, type DashboardSources, type DashboardWidget, type DashboardWidgetType } from "@/lib/dashboard-widgets";
import { widgetIcons } from "@/lib/widget-icons";
import { cn } from "@/lib/utils";

export type InspectorTab = "data" | "format" | "theme";
export type AppearanceDragState = { kind: "dashboard" | "palette" | "color" | "clear"; value: string };

type InspectorProps = {
  tab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  widget?: DashboardWidget;
  sources: WidgetSourceOption[];
  dashboardSources: DashboardSources;
  onUpdate: (widget: DashboardWidget) => void;
  dashboardAppearance?: DashboardAppearance;
  onDashboardAppearanceChange?: (appearance?: DashboardAppearance) => void;
  onDragState?: (state?: AppearanceDragState) => void;
  onDragEnd?: () => void;
};

/** Docked properties pane: every valid change is applied to the canvas straight away. */
export function WidgetInspector({ open, onToggle, ...props }: InspectorProps & { open: boolean; onToggle: () => void }) {
  const { widget } = props;
  return <aside className={cn("relative z-10 flex shrink-0 flex-col border-l bg-background transition-[width] motion-reduce:transition-none", open ? "w-80" : "w-11")} aria-label="Widget inspector">
    <div className="flex h-11 shrink-0 items-center gap-2 px-1.5">
      <Button variant="ghost" size="icon" className="size-8" onClick={onToggle} aria-label={open ? "Collapse inspector" : "Expand inspector"}>{open ? <ChevronRight className="size-4"/> : <ChevronLeft className="size-4"/>}</Button>
      {open && <h2 className="min-w-0 truncate text-sm font-semibold">{widget ? widget.title || widgetLabel(widget.type) : "Properties"}</h2>}
    </div>
    {open && <InspectorTabs {...props}/>}
  </aside>;
}

/** The pane without its frame, also shown in a dialog where there is no room to dock it. */
export function InspectorTabs({ tab, onTabChange, widget, sources, dashboardSources, onUpdate, dashboardAppearance, onDashboardAppearanceChange, onDragState, onDragEnd = () => undefined }: InspectorProps) {
  const drag = (event: DragEvent<HTMLElement>, kind: AppearanceDragState["kind"], value: string) => {
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData(kind === "dashboard" ? "text/jobdock-dashboard-palette" : kind === "palette" ? "text/jobdock-appearance-palette" : kind === "clear" ? "text/jobdock-appearance-clear" : "text/jobdock-appearance-color", value);
    onDragState?.({ kind, value });
    setAppearanceDragImage(event, kind === "color" ? value : undefined, kind === "clear");
  };
  return <Tabs value={tab} onValueChange={value => onTabChange(value as InspectorTab)} className="flex min-h-0 flex-1 flex-col">
    <TabsList className="mx-3 grid shrink-0 grid-cols-3"><TabsTrigger value="data" className="justify-center">Data</TabsTrigger><TabsTrigger value="format" className="justify-center">Format</TabsTrigger><TabsTrigger value="theme" className="justify-center">Theme</TabsTrigger></TabsList>
    <TabsContent value="data" className="mt-3 min-h-0 flex-1 overflow-y-auto border-t p-3">
      {widget ? <DataTab key={widget.id} widget={widget} sources={sources} dashboardSources={dashboardSources} onUpdate={onUpdate}/> : <NoSelection>Select a widget to choose what it shows.</NoSelection>}
    </TabsContent>
    <TabsContent value="format" className="mt-3 min-h-0 flex-1 space-y-5 overflow-y-auto border-t p-3">
      <ColorTools widget={widget} drag={drag} onDragEnd={onDragEnd} onUpdate={onUpdate}/>
      {widget ? <FormatTab key={widget.id} widget={widget} sources={sources} onUpdate={onUpdate}/> : <NoSelection>Select a widget to format it, or drag a color onto one.</NoSelection>}
    </TabsContent>
    <TabsContent value="theme" className="mt-3 min-h-0 flex-1 space-y-3 overflow-y-auto border-t p-3">
      <p className="text-xs text-muted-foreground">Colors for the whole dashboard. Widgets with their own colors keep them.</p>
      <div className="space-y-1.5">{dashboardPalettes.filter(item => item.scope === "dashboard").map(item => <PaletteButton key={item.id} item={item} active={dashboardAppearance?.palette?.id === item.id} onDragStart={event => drag(event, "dashboard", item.id)} onDragEnd={onDragEnd} onClick={() => onDashboardAppearanceChange?.({ schema_version: 1, palette: { id: item.id, version: 1 } })}/>)}</div>
      {dashboardAppearance && <Button variant="outline" size="sm" className="w-full" onClick={() => onDashboardAppearanceChange?.(undefined)}>Reset dashboard palette</Button>}
    </TabsContent>
  </Tabs>;
}

function DataTab({ widget, sources, dashboardSources, onUpdate }: { widget: DashboardWidget; sources: WidgetSourceOption[]; dashboardSources: DashboardSources; onUpdate: (widget: DashboardWidget) => void }) {
  const [draft, change] = useLiveDraft(widget, onUpdate, next => !widgetDataProblem(next, sources));
  const problem = widgetDataProblem(draft, sources), types = compatibleTypes(widget, sources);
  return <div className="space-y-5">
    {types.length > 1 && <section aria-labelledby="visual-type"><h3 id="visual-type" className="mb-2 text-sm font-medium">Visual</h3>
      <div role="radiogroup" aria-labelledby="visual-type" className="grid grid-cols-6 gap-1">{types.map(type => { const Icon = widgetIcons[type]; return <button type="button" role="radio" aria-checked={type === widget.type} aria-label={widgetLabel(type)} title={widgetLabel(type)} key={type} onClick={() => onUpdate(changeDashboardWidgetType(widget, type, dashboardSources))}
        className={cn("grid h-10 place-items-center rounded-md border outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring", type === widget.type ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground")}><Icon className="size-4"/></button>; })}</div></section>}
    <WidgetDataEditor draft={draft} sources={sources} onChange={change}/>
    {problem && <p role="alert" className="text-xs text-destructive">{problem} The canvas keeps the last valid version.</p>}
  </div>;
}

function FormatTab({ widget, sources, onUpdate }: { widget: DashboardWidget; sources: WidgetSourceOption[]; onUpdate: (widget: DashboardWidget) => void }) {
  const [draft, change] = useLiveDraft(widget, next => onUpdate({ ...next, title: next.title?.trim() || undefined }), () => true);
  const items = draft.sources.map(reference => { const source = sources.find(item => sourceKey(item) === sourceKey(reference)); return { key: sourceKey(reference), label: source?.title ?? reference.name, unit: source?.unit, color: draft.appearance?.series?.[sourceKey(reference)]?.color }; });
  return <div className="space-y-4">
    <WidgetAppearanceEditor draft={draft} sources={items} onChange={change}/>
    <Button variant="outline" size="sm" className="w-full" onClick={() => change({ ...widget, title: undefined, appearance: undefined })}>Reset to defaults</Button>
  </div>;
}

/**
 * Local copy of the widget for forms. Text being typed and temporarily invalid values
 * stay here; an outside change (undo, a dropped color) replaces the copy.
 */
function useLiveDraft(widget: DashboardWidget, commit: (widget: DashboardWidget) => void, valid: (widget: DashboardWidget) => boolean) {
  const [draft, setDraft] = useState(widget), latest = useRef(widget), own = useRef(false);
  useEffect(() => {
    if (own.current) { own.current = false; return; }
    latest.current = widget;
    setDraft(widget);
  }, [widget]);
  const change = (action: SetStateAction<DashboardWidget>) => {
    const next = typeof action === "function" ? action(latest.current) : action;
    latest.current = next;
    setDraft(next);
    if (valid(next)) { own.current = true; commit(next); }
  };
  return [draft, change] as const;
}

/** Visuals able to show exactly what the widget shows now, plus its current one. */
function compatibleTypes(widget: DashboardWidget, sources: WidgetSourceOption[]): DashboardWidgetType[] {
  return widgetCatalog.map(item => item.type).filter(type => {
    if (type === widget.type) return true;
    if (widget.type === "logs" || widget.type === "progress") return false;
    if (!widget.sources.length) return compatibleSourceKinds(type).some(kind => compatibleSourceKinds(widget.type).includes(kind));
    const options = widgetSourceOptions(type, sources);
    if (type === "starplot" && options.length < 3) return false;
    return widget.sources.every(source => options.some(option => sourceKey(option) === sourceKey(source)));
  });
}
export function widgetLabel(type: DashboardWidgetType) { return widgetCatalog.find(item => item.type === type)?.label ?? type; }

function NoSelection({ children }: { children: ReactNode }) {
  return <div className="px-4 py-8 text-center text-sm text-muted-foreground"><MousePointerClick className="mx-auto mb-2 size-5" aria-hidden/>{children}</div>;
}

function ColorTools({ widget, drag, onDragEnd, onUpdate }: { widget?: DashboardWidget; drag: (event: DragEvent<HTMLElement>, kind: AppearanceDragState["kind"], value: string) => void; onDragEnd: () => void; onUpdate: (widget: DashboardWidget) => void }) {
  const explicit = widget?.type === "logs" ? widget.appearance?.background_color : widget?.appearance?.accent_color;
  const [custom, setCustom] = useState(explicit ?? "#2563eb"), valid = /^#[0-9a-f]{6}$/i.test(custom);
  useEffect(() => setCustom(explicit ?? "#2563eb"), [widget?.id, explicit]);
  const apply = (kind: AppearanceDragState["kind"], value: string) => { if (widget) onUpdate(applyAppearance(widget, { kind, value })); };
  return <section aria-labelledby="quick-colors" className="space-y-3">
    <h3 id="quick-colors" className="text-sm font-medium">Colors</h3>
    <div className="grid grid-cols-11 gap-1"><button type="button" draggable aria-label="Remove explicit color" title="Remove color" className="grid aspect-square place-items-center rounded border" style={{ background: "repeating-conic-gradient(#e2e8f0 0 25%,#ffffff 0 50%) 50%/8px 8px" }} onDragStart={event => drag(event, "clear", "clear")} onDragEnd={onDragEnd} onClick={() => apply("clear", "clear")}><Eraser className="size-3 text-slate-700"/></button>{quickColors.map(color => <button type="button" key={color} draggable aria-label={`Apply ${color}`} className="aspect-square rounded border" style={{ background: color }} onDragStart={event => drag(event, "color", color)} onDragEnd={onDragEnd} onClick={() => apply("color", color)}/>)}</div>
    <div className="grid grid-cols-[2rem_1fr_auto_auto] items-center gap-1.5">
      <input aria-label="Custom color picker" type="color" className="size-8 cursor-pointer rounded border bg-transparent p-0.5" value={valid ? custom : "#2563eb"} onChange={event => setCustom(event.target.value)}/>
      <input aria-label="Custom color hex" className={cn("h-8 min-w-0 rounded-md border bg-background px-2 font-mono text-xs", !valid && "border-destructive")} value={custom} maxLength={7} onChange={event => setCustom(event.target.value)}/>
      <button type="button" draggable={valid} disabled={!valid} aria-label={`Drag custom color ${valid ? custom : "invalid"}`} title="Drag onto a widget or series" className="size-8 cursor-grab rounded-md border disabled:opacity-50" style={{ background: valid ? custom : undefined }} onDragStart={event => valid && drag(event, "color", custom.toLowerCase())} onDragEnd={onDragEnd}/>
      <Button type="button" variant="outline" size="icon" className="size-8" aria-label="Apply custom color" disabled={!widget || !valid} onClick={() => apply("color", custom.toLowerCase())}><PaintBucket className="size-3.5"/></Button>
    </div>
    <div className="grid grid-cols-2 gap-1.5">{dashboardPalettes.filter(item => item.scope === "widget").map(item => <PaletteButton key={item.id} item={item} active={widget?.appearance?.palette?.id === item.id} onDragStart={event => drag(event, "palette", item.id)} onDragEnd={onDragEnd} onClick={() => apply("palette", item.id)}/>)}</div>
  </section>;
}

function PaletteButton({ item, active, onDragStart, onDragEnd, onClick }: { item: (typeof dashboardPalettes)[number]; active: boolean; onDragStart: (event: DragEvent<HTMLButtonElement>) => void; onDragEnd: () => void; onClick: () => void }) {
  return <button type="button" draggable aria-pressed={active} onDragStart={onDragStart} onDragEnd={onDragEnd} onClick={onClick} className={cn("w-full space-y-1.5 rounded-md border p-2 text-left text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring", active && "border-primary ring-1 ring-primary/30")}><span className="block truncate">{item.name}</span><span className="flex h-3 overflow-hidden rounded-sm">{item.colors.map(color => <i key={color} className="flex-1" style={{ background: color }}/>)}</span></button>;
}

export function applyAppearance(widget: DashboardWidget, drag: AppearanceDragState): DashboardWidget {
  if (drag.kind === "clear") {
    const rest = { schema_version: 1 as const, ...widget.appearance };
    delete rest.palette; delete rest.accent_color; delete rest.gradient;
    if (widget.type === "logs") delete rest.background_color;
    return { ...widget, appearance: rest };
  }
  const palette = drag.kind === "palette" ? paletteByRef({ id: drag.value, version: 1 }) : undefined;
  const gradient = supportsGradient(widget.type) ? drag.kind === "color" ? gradientFromColor(drag.value) : palette ? gradientFromColors(palette.colors) : undefined : undefined;
  return { ...widget, appearance: { schema_version: 1, ...widget.appearance, ...(palette ? { palette: { id: palette.id, version: 1 as const } } : drag.kind === "color" ? (widget.type === "logs" ? { background_color: drag.value } : { accent_color: drag.value }) : {}), ...(gradient ? { gradient } : {}) } };
}
export function appearancePreview(drag: AppearanceDragState) {
  if (drag.kind === "clear") return "repeating-conic-gradient(rgb(226 232 240 / .72) 0 25%,rgb(255 255 255 / .72) 0 50%) 50%/16px 16px";
  if (drag.kind === "color") return `color-mix(in srgb, ${drag.value} 42%, transparent)`;
  const palette = paletteByRef({ id: drag.value, version: 1 });
  return palette ? `linear-gradient(135deg,${gradientFromColors(palette.colors).map(stop => `${stop.color} ${stop.offset * 100}%`).join(",")})` : "transparent";
}
function setAppearanceDragImage(event: DragEvent<HTMLElement>, color?: string,clear=false) { const node = document.createElement("div"); node.style.cssText = `position:fixed;left:-1000px;top:-1000px;display:flex;align-items:center;gap:6px;padding:7px 9px;border-radius:8px;background:#fff;color:#111827;border:1px solid #cbd5e1;box-shadow:0 8px 24px #0003`; node.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${clear?"#64748b":color ?? "#7c3aed"}" stroke-width="2"><path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2a2 2 0 0 0 2.8 0Z"/><path d="m5 2 5 5"/><path d="M2 13h15"/></svg>${clear?`<i style="width:18px;height:18px;border-radius:4px;background:repeating-conic-gradient(#cbd5e1 0 25%,#fff 0 50%) 50%/8px 8px"></i>`:color ? `<i style="width:18px;height:18px;border-radius:50%;background:${color}"></i>` : `<i style="width:28px;height:12px;border-radius:4px;background:linear-gradient(90deg,#2563eb,#7c3aed,#16a34a,#f59e0b,#dc2626)"></i>`}`; document.body.appendChild(node); event.dataTransfer.setDragImage(node, 12, 12); setTimeout(() => node.remove()); }
