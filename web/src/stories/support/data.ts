export { timestamp, matrix, distribution, progress, jobs, tables } from "@/test/fixtures";
import type { DashboardWidget, DashboardWidgetType } from "@/lib/dashboard-widgets";

export function widget(type: DashboardWidgetType, source: string = type): DashboardWidget {
  return { id: `story-${type}`, type, title: type.replaceAll("_", " "), size: { columns: 12, rows: 6 }, position: { x: 0, y: 0 }, sources: [{ kind: "table", name: source }] };
}
