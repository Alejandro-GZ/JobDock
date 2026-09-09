import { useState } from "react";
import { Responsive, useContainerWidth, noCompactor, verticalCompactor, type ResponsiveLayouts } from "react-grid-layout";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { DashboardWidget } from "@/lib/dashboard-widgets";
import { dashboardWidgetsToLayout, layoutToDashboardWidgets } from "@/lib/dashboard-layout";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";

const widgets: DashboardWidget[] = Array.from({ length: 8 }, (_, i) => ({ id: `widget-${i + 1}`, type: "kpi", title: `Widget ${i + 1}`, grid_columns: 12,
  position: { x: (i % 4) * 3, y: Math.floor(i / 4) * 5 }, size: { columns: 3, rows: 3 }, sources: [{ kind: "metric", name: `metric-${i + 1}` }] }));
const columns = { desktop: 12, mobile: 6 };
const constraints = Object.fromEntries(widgets.map(widget => [widget.id, {minW:2,maxW:6,minH:2,maxH:6}]));
function initialLayouts(): ResponsiveLayouts {
  const mobileWidgets = widgets.map((widget, i) => ({ ...widget, position: { x: (i % 2) * 3, y: Math.floor(i / 2) * 3 } }));
  return { desktop: dashboardWidgetsToLayout(widgets, {constraints}), mobile: dashboardWidgetsToLayout(mobileWidgets, {columns:6,constraints}) };
}
function restoreSnapshot(text: string): ResponsiveLayouts {
  const parsed = JSON.parse(text);
  if (parsed.version !== 1 || !parsed.layouts) throw new Error("Unsupported snapshot");
  return Object.fromEntries(Object.entries(columns).map(([key, cols]) => {
    const options = {columns:cols,constraints};
    const restored = layoutToDashboardWidgets(parsed.layouts[key], widgets, options);
    return [key, dashboardWidgetsToLayout(restored, options)];
  }));
}
function GridLayoutPrototype() {
  const { width, containerRef, mounted } = useContainerWidth();
  const [layouts, setLayouts] = useState(initialLayouts), [editing, setEditing] = useState(false), [compact, setCompact] = useState(false), [block, setBlock] = useState(true);
  const [breakpoint, setBreakpoint] = useState("desktop"), [snapshot, setSnapshot] = useState(""), [status, setStatus] = useState("Ready");
  const active = layouts[breakpoint] ?? [];
  return <section className="space-y-3 rounded border bg-card p-3" aria-label="Grid layout prototype">
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <label><input type="checkbox" checked={editing} onChange={e => setEditing(e.target.checked)}/> Edit mode</label>
      <label><input type="checkbox" checked={compact} onChange={e => { setCompact(e.target.checked); if (!e.target.checked) setBlock(true); }}/> Vertical compaction</label>
      <label><input type="checkbox" checked={block} onChange={e => { setBlock(e.target.checked); if (!e.target.checked) setCompact(true); }}/> Block collisions</label>
      <button className="rounded border px-2" onClick={() => { setSnapshot(JSON.stringify({ version: 1, layouts }, (key, value) => key === "moved" || key === "static" ? undefined : value, 2)); setStatus("Serialized"); }}>Serialize</button>
      <button className="rounded border px-2" onClick={() => { try { setLayouts(restoreSnapshot(snapshot)); setStatus("Restored"); } catch (e) { setStatus(`Invalid snapshot: ${(e as Error).message}`); } }}>Restore</button>
      <button className="rounded border px-2" onClick={() => { setCompact(false); setBlock(true); setLayouts(initialLayouts()); setStatus("Reset"); }}>Reset</button>
      <span>{breakpoint} · {columns[breakpoint as keyof typeof columns]} columns</span>
    </div>
    <div ref={containerRef} data-grid-prototype>
      {mounted && <Responsive width={width} layouts={layouts} breakpoints={{ desktop: 720, mobile: 0 }} cols={columns} rowHeight={32} margin={[8,8]} containerPadding={[0,0]}
        dragConfig={{ enabled: editing, handle: ".prototype-handle" }} resizeConfig={{ enabled: editing, handles: ["se"] }}
        compactor={{ ...(compact ? verticalCompactor : noCompactor), preventCollision: block }}
        onBreakpointChange={setBreakpoint} onLayoutChange={(_, next) => setLayouts(next)}>
        {widgets.map(widget => { const item = active.find(item => item.i === widget.id); return <div key={widget.id} data-prototype-widget={widget.id} className="overflow-hidden rounded border bg-background p-2">
          <div className={`prototype-handle select-none text-sm font-medium ${editing ? "cursor-move" : ""}`}>{widget.title}</div>
          <div className="mt-2 text-xs text-muted-foreground">Synthetic metric {widget.id.slice(-1)}</div>
          <div className="text-xl font-semibold">{Number(widget.id.slice(-1)) * 12}%</div>
          <div className="text-xs" data-geometry>{item ? `${item.x},${item.y} · ${item.w}×${item.h}` : ""}</div>
        </div>; })}
      </Responsive>}
    </div>
    <label className="block text-xs">Layout snapshot<textarea aria-label="Layout snapshot" className="mt-1 h-28 w-full rounded border bg-background p-2 font-mono" value={snapshot} onChange={e => setSnapshot(e.target.value)}/></label>
    <output role="status" className="text-xs">{status}</output>
    <details><summary className="text-xs">Current layout</summary><pre data-layout-state className="overflow-auto text-xs">{JSON.stringify(layouts)}</pre></details>
  </section>;
}
const meta = { title: "Evaluation/GridLayoutPrototype", component: GridLayoutPrototype } satisfies Meta<typeof GridLayoutPrototype>;
export default meta;
export const EightWidgets: StoryObj<typeof meta> = {};
