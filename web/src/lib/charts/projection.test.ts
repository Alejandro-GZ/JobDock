import { expect, it, vi } from "vitest";
import { projectionFixture } from "@/test/fixtures/ml";
import { loadProjection, projectionModel } from "./projection";
import { projectionOption } from "./projection-option";

it("loads 20,000 sampled rows through API-sized offset pages and deduplicates cursors", async () => {
  const table = projectionFixture(21000);
  const fetch = vi.fn(async (query: string) => { const p = new URLSearchParams(query); const offset = Number(p.get("offset")); expect(p.get("limit")).toBe("500"); expect(p.get("sample")).toBe("true"); return { ...table, items: table.items.slice(offset, offset + 500) }; });
  const result = await loadProjection(fetch);
  expect(result.items).toHaveLength(20000); expect(result.total).toBe(21000); expect(fetch).toHaveBeenCalledTimes(40);
  expect(new Set(result.items.map(row => row.cursor)).size).toBe(20000);
});
it("rejects incomplete page failures and stops fetching when cancelled", async () => {
  const first = projectionFixture(1000); first.items = first.items.slice(0, 500);
  const fetch = vi.fn().mockResolvedValueOnce(first).mockRejectedValue(new Error("offline"));
  await expect(loadProjection(fetch)).rejects.toThrow("offline");
  const controller = new AbortController(); controller.abort();
  const unused = vi.fn(); await expect(loadProjection(unused, controller.signal)).rejects.toThrow(); expect(unused).not.toHaveBeenCalled();
});
it("preserves categories, sample identity, z sizes and equal padded axis spans", () => {
  const table = projectionFixture(3); Object.assign(table.items[0].values, { x: -10, y: 0, z: 20, color: "red" });
  table.items[2].values.x = NaN;
  const model = projectionModel(table, "color", ["#123456", "#abcdef"]);
  expect(model.points).toHaveLength(2); expect(model.points[0].id).toBe("sample-0");
  expect(model.groups.map(group => group.name)).toEqual(["red", "Unassigned"]);
  expect(model.groups[0].data[0]).toEqual([-10, 0, 14, 0]);
  expect(model.xDomain[1] - model.xDomain[0]).toBeCloseTo(model.yDomain[1] - model.yDomain[0]);
  const option = projectionOption(model);
  expect(option.series).toMatchObject([{ type: "scatter", progressive: 2000, large: false, itemStyle: { color: "#123456" } }, { type: "scatter" }]);
  expect(option.dataZoom).toMatchObject([{ xAxisIndex: [0], yAxisIndex: [0], start: 0, end: 100 }]);
});
it("handles coincident points and escapes sample metadata in tooltips", () => {
  const table = projectionFixture(1); table.items[0].values.sample_id = "<img src=x>";
  const model = projectionModel(table, "label", []);
  expect(model.xDomain[1]).toBeGreaterThan(model.xDomain[0]);
  const option = projectionOption(model, 50);
  expect(option.dataZoom).toMatchObject([{ start: 25, end: 75 }]);
  const tooltip = option.tooltip as { formatter: (p: unknown) => string };
  expect(tooltip.formatter({ value: model.groups[0].data[0] })).toContain("&lt;img src=x&gt;");
});
