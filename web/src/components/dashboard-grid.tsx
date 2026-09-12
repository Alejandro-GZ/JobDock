import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import GridLayout, { noCompactor, type Layout } from "react-grid-layout";
import { dashboardWidgetsToLayout } from "@/lib/dashboard-layout";
import type { DashboardWidget } from "@/lib/dashboard-widgets";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";

const compactor = { ...noCompactor, preventCollision: true };

/** RGL owns tile positioning and internal drag; palette drops remain native DnD. */
export function DashboardGrid({ widgets, editing, direct, reduced, children, onDragStart, onDragStop }: {
  widgets: DashboardWidget[];
  editing: boolean;
  direct: boolean;
  reduced: boolean;
  children: ReactNode;
  onDragStart: (id: string) => void;
  onDragStop: (layout: Layout) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const layout = useMemo(() => dashboardWidgetsToLayout(widgets), [widgets]);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div data-dashboard-grid ref={host} className="h-full min-h-0">
    {size.width > 0 && <GridLayout width={size.width} layout={layout}
      className={direct || reduced ? "[&>.react-grid-item]:transition-none!" : undefined}
      gridConfig={{ cols: 12, rowHeight: Math.max(1, (size.height - 44) / 12), margin: [4, 4], containerPadding: [0, 0] }}
      compactor={compactor} resizeConfig={{ enabled: false }}
      dragConfig={{ enabled: editing, handle: ".dashboard-drag-handle" }}
      onDragStart={(_layout, _old, item) => { if (item) onDragStart(item.i); }}
      onDragStop={layout => onDragStop(layout)}>{children}</GridLayout>}
  </div>;
}
