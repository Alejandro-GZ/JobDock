import { afterEach, describe, expect, it } from "vitest";
import { filterDescription, filterNumericSources, parseTableFilters, removeFilter, rowMatches, setFilter, tableFilterQuery, toggleFilterValue, widgetIsFiltered, type DashboardFilter } from "./dashboard-filters";
import { restoreDashboardWidgets, type DashboardWidget, type DashboardWidgetType } from "./dashboard-widgets";
import { clearOfflineDashboardSnapshot, configureOfflineDashboardSnapshot, offlineDashboardTable, offlineDashboardTableValues } from "./offline-dashboard-data";

const column = { scope: "column" as const, field: "class", origin: "pie" };
const widget = (type: DashboardWidgetType, id = "chart"): DashboardWidget => ({ id, type, size: { columns: 6, rows: 3 }, position: { x: 0, y: 0 }, sources: [{ kind: "metric", name: "loss" }, { kind: "metric", name: "accuracy" }] });
const series = (name: string, stepped = true) => ({ kind: "metric", name, points: [0, 1, 2, 3].map(index => ({ timestamp: index * 3600e3, value: index, ...(stepped ? { step: index * 10 } : {}) })) });

describe("dashboard filters", () => {
  it("replaces a selection by default and adds to it on request", () => {
    let filters = toggleFilterValue([], column, "cat");
    filters = toggleFilterValue(filters, column, "dog");
    expect(filters).toEqual([{ ...column, values: ["dog"] }]);
    filters = toggleFilterValue(filters, column, "cat", true);
    expect(filters[0].values).toEqual(["dog", "cat"]);
    expect(toggleFilterValue(filters, column, "cat")[0].values).toEqual(["cat"]);
    expect(toggleFilterValue(toggleFilterValue(filters, column, "cat"), column, "cat")).toEqual([]);
  });
  it("keeps one filter per field, whichever widget set it last", () => {
    const filters = setFilter([{ ...column, values: ["cat"] }], { ...column, origin: "slicer", values: ["dog"] });
    expect(filters).toEqual([{ ...column, origin: "slicer", values: ["dog"] }]);
    expect(removeFilter(filters, { scope: "column", field: "other" })).toHaveLength(1);
    expect(removeFilter(filters, column)).toEqual([]);
  });
  it("never builds a request with more conditions than the server accepts", () => {
    const filters = setFilter([], { ...column, values: Array.from({ length: 200 }, (_, index) => `v${index}`) });
    expect(filters).toHaveLength(1);
    expect(setFilter(filters, { ...column, field: "split", values: ["train"] })).toBe(filters);
  });
  it("writes only the conditions a table can use, and not the widget's own", () => {
    const filters: DashboardFilter[] = [{ ...column, values: ["a=b&c", "ñ"] }, { scope: "column", field: "score", origin: "slicer", min: .5 }, { scope: "step", field: "", origin: "plot", min: 1, max: 2 }];
    const query = tableFilterQuery(filters, ["class", "score"]);
    expect(new URLSearchParams(query).getAll("any")).toEqual(["class=a=b&c", "class=ñ"]);
    expect(new URLSearchParams(query).getAll("range")).toEqual(["score=0.5,"]);
    expect(tableFilterQuery(filters, ["class", "score"], "pie")).toBe("range=score%3D0.5%2C");
    expect(tableFilterQuery(filters, ["other"])).toBe("");
    const parsed = parseTableFilters(new URLSearchParams(query)), row = (name: string | null, score: number) => ({ values: { class: name, score } });
    expect([row("ñ", .5), row("a=b&c", .9), row("ñ", .4), row("x", .9), row(null, .9)].map(item => rowMatches(item, parsed))).toEqual([true, true, false, false, false]);
  });
  it("combines the time range preset with step and series filters", () => {
    const sources = [series("loss"), series("accuracy")];
    const filters: DashboardFilter[] = [{ scope: "step", field: "", origin: "other", min: 0, max: 20 }, { scope: "series", field: "", origin: "other", values: ["metric:loss"] }];
    const result = filterNumericSources({ ...widget("lineplot"), time_range: "1h" }, sources, filters);
    // The preset keeps steps 20 and 30; the filter then leaves 20.
    expect(result.sources.map(item => [item.name, item.points.map(point => point.step)])).toEqual([["loss", [20]]]);
    expect(result.range).toBe("all");
    expect(sources[0].points).toHaveLength(4);
  });
  it("leaves a widget whole when a filter cannot apply to it", () => {
    const step: DashboardFilter = { scope: "step", field: "", origin: "other", min: 0, max: 0 }, other: DashboardFilter = { scope: "series", field: "", origin: "other", values: ["metric:f1"] };
    expect(filterNumericSources(widget("lineplot"), [series("loss", false)], [step, other]).sources[0].points).toHaveLength(4);
    expect(filterNumericSources(widget("kpi"), [series("loss")], [step]).sources[0].points).toHaveLength(4);
    expect(filterNumericSources(widget("lineplot", "other"), [series("loss")], [step]).sources[0].points).toHaveLength(4);
    expect(widgetIsFiltered(widget("lineplot"), [series("loss", false)], undefined, [step, other])).toBe(false);
    expect(widgetIsFiltered(widget("lineplot"), [series("loss")], undefined, [step])).toBe(true);
    expect(widgetIsFiltered(widget("data_grid"), [], ["score"], [{ ...column, values: ["cat"] }])).toBe(false);
    expect(widgetIsFiltered(widget("data_grid"), [], ["class"], [{ ...column, values: ["cat"] }])).toBe(true);
  });
  it("describes filters briefly", () => {
    expect(filterDescription({ ...column, values: ["a", "b", "c", "d"] })).toBe("a, b and 2 more");
    expect(filterDescription({ scope: "series", field: "", origin: "", values: ["metric:loss"] })).toBe("loss");
    expect(filterDescription({ scope: "step", field: "", origin: "", min: 5 })).toBe("from 5");
  });
  it("restores a slicer with one kind of source", () => {
    const base = { ...widget("slicer"), grid_columns: 12 as const };
    expect(restoreDashboardWidgets([base])?.[0]).toMatchObject({ slicer_dimension: "series", sources: base.sources });
    const table = restoreDashboardWidgets([{ ...base, slicer_dimension: "step", table_columns: ["class", "split"], sources: [...base.sources, { kind: "table", name: "predictions" }] }])?.[0];
    expect(table?.sources).toEqual([{ kind: "table", name: "predictions" }]);
    expect(table?.table_columns).toEqual(["class"]);
    expect(table?.slicer_dimension).toBeUndefined();
  });
});

describe("filters in an offline report", () => {
  afterEach(clearOfflineDashboardSnapshot);
  it("answers like the server", () => {
    const items = [["cat", .2], ["dog", .8], ["dog", .9]].map(([name, score], index) => ({ cursor: index + 1, timestamp: "2026-08-29T10:00:00Z", values: { class: name, score } }));
    configureOfflineDashboardSnapshot({ attemptID: "attempt", logFragments: [], tables: { predictions: { attempt_id: "attempt", name: "predictions", subtype: "table", columns: [{ name: "class", type: "string" }, { name: "score", type: "number" }], items, total: 3 } } });
    const page = offlineDashboardTable("attempt", "predictions", "limit=10&any=class%3Ddog&range=score%3D%2C0.85&any=split%3Dtrain");
    expect(page?.items.map(item => item.cursor)).toEqual([2]);
    expect(page?.filtered_by).toEqual(["class", "score"]);
    expect(offlineDashboardTableValues("attempt", "predictions", "class", "limit=1")).toMatchObject({ items: [{ value: "dog", count: 2 }], total: 2 });
    expect(offlineDashboardTableValues("attempt", "predictions", "score", "any=class%3Ddog")).toMatchObject({ min: .8, max: .9, items: [] });
    expect(offlineDashboardTableValues("attempt", "predictions", "missing", "")).toBeUndefined();
  });
});
