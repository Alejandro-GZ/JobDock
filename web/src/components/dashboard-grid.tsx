import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import GridLayout, { noCompactor, type Layout } from "react-grid-layout";
import { Maximize2 } from "lucide-react";
import { dashboardBreakpoint, dashboardColumns, responsiveDashboardLayout } from "@/lib/dashboard-responsive-layout";
import type { DashboardWidget } from "@/lib/dashboard-widgets";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";

const compactor = { ...noCompactor, preventCollision: true };

/** RGL owns tile positioning and internal drag; palette drops remain native DnD. */
export function DashboardGrid({ widgets, editing, direct, reduced, children, onDragStart, onDragStop, onResizeStart, onResize, onResizeStop }: {
  widgets: DashboardWidget[];
  editing: boolean;
  direct: boolean;
  reduced: boolean;
  children: ReactNode;
  onDragStart: (id: string) => void;
  onDragStop: (layout: Layout) => void;
  onResizeStart: () => void;
  onResize: (layout: Layout) => void;
  onResizeStop: (layout: Layout) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const breakpoint = editing ? "desktop" : dashboardBreakpoint(size.width);
  const compact = breakpoint === "tablet" || breakpoint === "mobile";
  const layout = useMemo(() => responsiveDashboardLayout(widgets, breakpoint), [widgets, breakpoint]);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div data-dashboard-grid data-breakpoint={breakpoint} ref={host} className="h-full min-h-0">
    {size.width > 0 && <GridLayout key={breakpoint} width={size.width} layout={layout}
      className={direct || reduced ? "[&>.react-grid-item]:transition-none!" : undefined}
      gridConfig={{ cols: dashboardColumns[breakpoint], rowHeight: compact ? 56 : Math.max(editing ? 1 : 32, (size.height - 44) / 12), margin: [4, 4], containerPadding: [0, 0] }}
      compactor={compactor} resizeConfig={{ enabled: editing, handles: ["se"], handleComponent: (axis, ref) =>
        <span ref={ref} role="img" aria-label="Drag to resize widget" title="Drag to resize widget"
          style={{ width: 32, height: 32, padding: 8, background: "none" }}
          className={`react-resizable-handle react-resizable-handle-${axis} z-10 touch-none text-muted-foreground after:hidden!`}><Maximize2 className="size-4" /></span> }}
      dragConfig={{ enabled: editing, handle: ".dashboard-drag-handle" }}
      onDragStart={(_layout, _old, item) => { if (item) onDragStart(item.i); }}
      onDragStop={layout => onDragStop(layout)}
      onResizeStart={onResizeStart} onResize={layout => onResize(layout)} onResizeStop={layout => onResizeStop(layout)}>{children}</GridLayout>}
  </div>;
}
