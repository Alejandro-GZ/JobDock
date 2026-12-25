import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import GridLayout, { noCompactor, type Compactor, type Layout, type LayoutItem } from "react-grid-layout";
import { arrangeDashboardLayout } from "@/lib/dashboard-arrange";
import { dashboardBreakpoint, dashboardColumns, responsiveDashboardLayout } from "@/lib/dashboard-responsive-layout";
import type { DashboardWidget } from "@/lib/dashboard-widgets";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";

export const dashboardGridGap = 4;
type Gesture = { id: string; origin: LayoutItem[] };

/** RGL owns pointer tracking and tile positions; `arrangeDashboardLayout` decides who makes room. */
export function DashboardGrid({ widgets, editing, direct, reduced, children, onDragStart, onDragStop, onResizeStart, onResize, onResizeStop }: {
  widgets: DashboardWidget[];
  editing: boolean;
  direct: boolean;
  reduced: boolean;
  children: ReactNode;
  onDragStart: (id: string) => void;
  onDragStop: (layout: Layout) => void;
  onResizeStart: (id: string) => void;
  onResize: (layout: Layout) => void;
  onResizeStop: (layout: Layout) => void;
}) {
  const host = useRef<HTMLDivElement>(null), gesture = useRef<Gesture | undefined>(undefined);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const breakpoint = editing ? "desktop" : dashboardBreakpoint(size.width);
  const compact = breakpoint === "tablet" || breakpoint === "mobile";
  const layout = useMemo(() => responsiveDashboardLayout(widgets, breakpoint), [widgets, breakpoint]);
  // RGL moves only the active tile (overlap is allowed for an instant) and then asks the
  // compactor for the board. Resolving from the gesture's origin keeps drags reversible.
  const compactor = useMemo<Compactor>(() => ({ ...noCompactor, allowOverlap: true, preventCollision: false, compact: current => {
    const active = gesture.current && current.find(item => item.i === gesture.current!.id);
    return active ? arrangeDashboardLayout(gesture.current!.origin, active) : current.map(item => ({ ...item }));
  } }), []);
  const begin = (current: Layout, id: string) => { gesture.current = { id, origin: current.map(item => ({ ...item })) }; };
  const end = (current: Layout, commit: (layout: Layout) => void) => { gesture.current = undefined; commit(current); };
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div data-dashboard-grid data-breakpoint={breakpoint} ref={host} className="h-full min-h-0">
    {size.width > 0 && <GridLayout key={breakpoint} width={size.width} layout={layout}
      className={direct || reduced ? "[&>.react-grid-item:not(.react-grid-placeholder)]:transition-none!" : undefined}
      gridConfig={{ cols: dashboardColumns[breakpoint], rowHeight: compact ? 56 : dashboardRowHeight(size.height), margin: [dashboardGridGap, dashboardGridGap], containerPadding: [0, 0] }}
      compactor={compactor} resizeConfig={{ enabled: editing, handles: ["e", "s", "w", "sw", "se"], handleComponent: (axis, ref) =>
        <span ref={ref} data-resize-handle={axis} title="Drag to resize widget" {...(axis === "se" ? { role: "img", "aria-label": "Drag to resize widget" } : { "aria-hidden": true })}
          className={`dashboard-resize-handle dashboard-resize-${axis}`}/> }}
      dragConfig={{ enabled: editing, handle: ".dashboard-drag-handle" }}
      onDragStart={(current, _old, item) => { if (item) { begin(current, item.i); onDragStart(item.i); } }}
      onDragStop={current => end(current, onDragStop)}
      onResizeStart={(current, _old, item) => { if (item) { begin(current, item.i); onResizeStart(item.i); } }}
      onResize={current => onResize(compactor.compact(current, dashboardColumns[breakpoint]))}
      onResizeStop={current => end(current, onResizeStop)}>{children}</GridLayout>}
  </div>;
}

/** Twelve rows fill the visible canvas; short canvases scroll instead of squashing tiles. */
export function dashboardRowHeight(height: number) { return Math.max(32, (height - 11 * dashboardGridGap) / 12); }

/** Grid cell under a pointer, for drops coming from outside the grid. */
export function dashboardCellAt(grid: Element, clientX: number, clientY: number) {
  const bounds = grid.getBoundingClientRect();
  const cell = (value: number, size: number) => Number.isFinite(value / size) ? Math.max(0, Math.floor(value / size)) : 0;
  return { x: cell(clientX - bounds.left, (bounds.width + dashboardGridGap) / 12), y: cell(clientY - bounds.top, dashboardRowHeight(bounds.height) + dashboardGridGap) };
}
