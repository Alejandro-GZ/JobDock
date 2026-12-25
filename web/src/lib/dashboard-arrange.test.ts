import { describe, expect, it } from "vitest";
import { arrangeDashboardLayout, arrangeDashboardWidgets, boxesOverlap, duplicateDashboardWidget, firstFreeSlot, insertDashboardWidget, tidyDashboardWidgets } from "./dashboard-arrange";
import { dashboardWidgetsToLayout } from "./dashboard-layout";
import type { DashboardWidget } from "./dashboard-widgets";

const widget = (id: string, x: number, y: number, columns: number, rows: number): DashboardWidget => ({ id, type: "kpi", grid_columns: 12, position: { x, y }, size: { columns, rows }, sources: [{ kind: "metric", name: id }] });
const at = (widgets: DashboardWidget[], id: string) => { const item = widgets.find(entry => entry.id === id)!; return [item.position.x, item.position.y, item.size.columns, item.size.rows]; };

describe("arrangeDashboardWidgets", () => {
  it("swaps equal neighbours instead of blocking the move", () => {
    const next = arrangeDashboardWidgets([widget("a", 0, 0, 6, 4), widget("b", 6, 0, 6, 4)], "b", { x: 0 });
    expect(at(next, "b")).toEqual([0, 0, 6, 4]);
    expect(at(next, "a")).toEqual([6, 0, 6, 4]);
  });
  it("pushes a neighbour down when it cannot take the vacated space", () => {
    const next = arrangeDashboardWidgets([widget("a", 0, 0, 12, 3), widget("b", 0, 3, 4, 2), widget("c", 0, 5, 12, 2)], "b", { y: 0 });
    expect(at(next, "b")).toEqual([0, 0, 4, 2]);
    expect(at(next, "a")).toEqual([0, 2, 12, 3]);
    expect(at(next, "c")).toEqual([0, 5, 12, 2]);
  });
  it("grows over a neighbour, cascades downward and leaves unrelated holes alone", () => {
    const next = arrangeDashboardWidgets([widget("a", 0, 0, 6, 4), widget("b", 6, 0, 6, 4), widget("c", 6, 4, 6, 2), widget("far", 0, 9, 3, 2)], "a", { w: 8 });
    expect(at(next, "a")).toEqual([0, 0, 8, 4]);
    expect(at(next, "b")).toEqual([6, 4, 6, 4]);
    expect(at(next, "c")).toEqual([6, 8, 6, 2]);
    expect(at(next, "far")).toEqual([0, 9, 3, 2]);
  });
  it("starts from the origin, so returning restores the board", () => {
    const origin = dashboardWidgetsToLayout([widget("a", 0, 0, 6, 4), widget("b", 6, 0, 6, 4)]);
    arrangeDashboardLayout(origin, { ...origin[1], x: 0 });
    expect(arrangeDashboardLayout(origin, origin[1])).toEqual(origin);
  });
  it("clamps to the board and keeps every non-geometric field", () => {
    const source = { ...widget("a", 0, 0, 6, 4), title: "Loss", appearance: { schema_version: 1 as const, padding: "none" as const } };
    const [next] = arrangeDashboardWidgets([source], "a", { x: 40, y: -3 });
    expect(next).toEqual({ ...source, position: { x: 6, y: 0 } });
  });
  it("never overlaps or loses a tile, for any move or resize", () => {
    let seed = 7;
    const random = (limit: number) => { seed = (seed * 48271) % 2147483647; return seed % limit; };
    for (let round = 0; round < 400; round++) {
      let widgets: DashboardWidget[] = [];
      for (let index = 0; index < 2 + random(9); index++) widgets = insertDashboardWidget(widgets, widget(`w${index}`, 0, 0, 1 + random(12), 1 + random(5)));
      const chosen = widgets[random(widgets.length)];
      const next = arrangeDashboardWidgets(widgets, chosen.id, random(2) ? { x: random(12), y: random(12) } : { w: 1 + random(12), h: 1 + random(12) });
      expect(next.map(item => item.id)).toEqual(widgets.map(item => item.id));
      const layout = dashboardWidgetsToLayout(next);
      layout.forEach((item, index) => layout.slice(index + 1).forEach(other => expect(boxesOverlap(item, other)).toBe(false)));
    }
  });
});

describe("adding widgets", () => {
  it("fills the first hole that fits", () => {
    const widgets = [widget("a", 0, 0, 4, 3), widget("b", 8, 0, 4, 3)];
    expect(firstFreeSlot(widgets, { columns: 4, rows: 3 })).toEqual({ x: 4, y: 0 });
    expect(firstFreeSlot(widgets, { columns: 6, rows: 3 })).toEqual({ x: 0, y: 3 });
    expect(at(insertDashboardWidget(widgets, widget("n", 0, Number.MAX_SAFE_INTEGER, 4, 3)), "n")).toEqual([4, 0, 4, 3]);
  });
  it("makes room when dropped on a tile", () => {
    const next = insertDashboardWidget([widget("a", 0, 0, 12, 3)], widget("n", 0, 0, 6, 2), { x: 3, y: 0 });
    expect(at(next, "n")).toEqual([3, 0, 6, 2]);
    expect(at(next, "a")).toEqual([0, 2, 12, 3]);
  });
  it("duplicates beside the original when there is space, below otherwise", () => {
    const beside = duplicateDashboardWidget([widget("a", 0, 0, 6, 3)], "a", "copy");
    expect(at(beside, "copy")).toEqual([6, 0, 6, 3]);
    expect(beside[1].sources).toEqual(beside[0].sources);
    expect(beside[1].sources).not.toBe(beside[0].sources);
    expect(at(duplicateDashboardWidget([widget("a", 0, 0, 12, 3)], "a", "copy"), "copy")).toEqual([0, 3, 12, 3]);
  });
  it("closes gaps only when asked to tidy", () => {
    const next = tidyDashboardWidgets([widget("a", 0, 2, 6, 2), widget("b", 0, 8, 12, 2)]);
    expect(at(next, "a")).toEqual([0, 0, 6, 2]);
    expect(at(next, "b")).toEqual([0, 2, 12, 2]);
  });
});
