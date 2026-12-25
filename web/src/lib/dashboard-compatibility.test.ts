import { describe, expect, it } from "vitest";
import { boxesOverlap, tidyDashboardWidgets } from "@/lib/dashboard-arrange";
import { dashboardWidgetsToLayout, layoutToDashboardWidgets } from "@/lib/dashboard-layout";
import { restoreDashboardWidgets, type DashboardWidget } from "@/lib/dashboard-widgets";

/** Payloads as saved by earlier releases, before React Grid Layout. Do not "modernize" them. */
const saved = {
  // First release: two columns and no grid_columns field.
  twoColumns: [
    { id: "loss", type: "lineplot", title: "Loss", size: { columns: 1, rows: 1 }, position: { x: 0, y: 0 }, sources: [{ kind: "metric", name: "loss" }], x_axis: "step" },
    { id: "cpu", type: "lineplot", size: { columns: 1, rows: 1 }, position: { x: 1, y: 0 }, sources: [{ kind: "resource", name: "cpu" }], x_axis: "time" },
    { id: "matrix", type: "confusion_matrix", size: { columns: 2, rows: 1 }, position: { x: 0, y: 1 }, sources: [{ kind: "matrix", name: "validation" }] },
  ],
  fourColumns: [
    { id: "kpi", type: "kpi", grid_columns: 4, size: { columns: 1, rows: 1 }, position: { x: 0, y: 0 }, sources: [{ kind: "metric", name: "accuracy" }], show_delta: true },
    { id: "table", type: "data_grid", grid_columns: 4, size: { columns: 3, rows: 2 }, position: { x: 1, y: 0 }, sources: [{ kind: "table", name: "predictions" }], table_page_size: 25 },
  ],
  // Twelve columns with a deliberate gap between both widgets.
  twelveColumns: [
    { id: "progress", type: "progress", grid_columns: 12, size: { columns: 12, rows: 2 }, position: { x: 0, y: 0 }, sources: [{ kind: "progress", name: "progress" }] },
    { id: "logs", type: "logs", grid_columns: 12, size: { columns: 5, rows: 6 }, position: { x: 7, y: 5 }, sources: [{ kind: "log", name: "stdout" }, { kind: "log", name: "stderr" }] },
  ],
  overlapping: [
    { id: "a", type: "lineplot", grid_columns: 12, size: { columns: 8, rows: 3 }, position: { x: 0, y: 0 }, sources: [{ kind: "metric", name: "loss" }] },
    { id: "b", type: "lineplot", grid_columns: 12, size: { columns: 8, rows: 3 }, position: { x: 4, y: 1 }, sources: [{ kind: "metric", name: "accuracy" }] },
  ],
};
const overlaps = (widgets: DashboardWidget[]) => { const layout = dashboardWidgetsToLayout(widgets); return layout.some((a, i) => layout.slice(i + 1).some(b => boxesOverlap(a, b))); };
const place = (widget: DashboardWidget) => [widget.id, widget.position.x, widget.position.y, widget.size.columns, widget.size.rows];

describe("dashboards saved by earlier releases", () => {
  it.each(Object.entries(saved))("loads %s without losing widgets, sources or titles", (_, widgets) => {
    const restored = restoreDashboardWidgets(JSON.parse(JSON.stringify(widgets)))!;
    expect(restored.map(widget => widget.id).sort()).toEqual(widgets.map(widget => widget.id).sort());
    for (const before of widgets) {
      const after = restored.find(widget => widget.id === before.id)!;
      expect(after.type).toBe(before.type);
      expect(after.sources).toEqual(before.sources);
      expect(after.title).toBe("title" in before ? before.title : undefined);
    }
    expect(overlaps(restored)).toBe(false);
  });

  it("scales the old grids to twelve columns", () => {
    expect(restoreDashboardWidgets(saved.twoColumns)!.map(place)).toEqual([["loss", 0, 0, 6, 6], ["cpu", 6, 0, 6, 6], ["matrix", 0, 6, 12, 6]]);
    expect(restoreDashboardWidgets(saved.fourColumns)!.map(place)).toEqual([["kpi", 0, 0, 3, 3], ["table", 3, 0, 9, 6]]);
  });

  it("leaves a valid twelve-column layout exactly where it was, gaps included", () => {
    expect(restoreDashboardWidgets(saved.twelveColumns)!.map(place)).toEqual([["progress", 0, 0, 12, 2], ["logs", 7, 5, 5, 6]]);
  });

  it.each(Object.entries(saved))("keeps %s stable once it has been saved again", (_, widgets) => {
    const first = restoreDashboardWidgets(widgets)!, throughGrid = layoutToDashboardWidgets(dashboardWidgetsToLayout(first), first);
    expect(restoreDashboardWidgets(JSON.parse(JSON.stringify(throughGrid)))!.map(place)).toEqual(first.map(place));
    expect(overlaps(tidyDashboardWidgets(first))).toBe(false);
  });
});
