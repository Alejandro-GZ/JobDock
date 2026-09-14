import { verticalCompactor, type Layout } from "react-grid-layout";
import { dashboardWidgetsToLayout } from "./dashboard-layout";
import type { DashboardWidget } from "./dashboard-widgets";

export const dashboardBreakpoints = { large: 1200, desktop: 720, tablet: 480, mobile: 0 };
export type DashboardBreakpoint = keyof typeof dashboardBreakpoints;
export const dashboardColumns = { large: 12, desktop: 12, tablet: 6, mobile: 1 };

export function dashboardBreakpoint(width: number): DashboardBreakpoint {
  return width >= 1200 ? "large" : width >= 720 ? "desktop" : width >= 480 ? "tablet" : "mobile";
}

/** Derived viewing geometry only. Never pass compact layouts to persistence. */
export function responsiveDashboardLayout(widgets: readonly DashboardWidget[], breakpoint: DashboardBreakpoint): Layout {
  const canonical = dashboardWidgetsToLayout(widgets);
  if (breakpoint === "large" || breakpoint === "desktop") return canonical;
  const columns = dashboardColumns[breakpoint];
  const ordered = [...canonical].sort((a, b) => a.y - b.y || a.x - b.x);
  const generated = ordered.map((item, index) => {
    const w = breakpoint === "mobile" ? 1 : Math.max(3, Math.ceil(item.w / 2));
    return { ...item, x: Math.min(columns - w, Math.floor(item.x / 2)), y: index * 12,
      w, h: Math.max(4, item.h), minW: 1, maxW: columns };
  });
  return verticalCompactor.compact(generated, columns);
}
