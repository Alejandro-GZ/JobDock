// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/api";
import { ObservabilityDashboard } from "@/components/observability-dashboard";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { DashboardWidget, DashboardWidgetType } from "@/lib/dashboard-widgets";
import { clearOfflineDashboardSnapshot, configureOfflineDashboardSnapshot } from "@/lib/offline-dashboard-data";
import { stubResizeObserver } from "@/test/resize-observer";

vi.mock("@/components/charts/echart", () => ({ EChart: ({ label }: { label: string }) => <div role="img" aria-label={label}/>, additiveClick: () => false }));
stubResizeObserver();

const rows = [["cat", "train", 4], ["cat", "test", 1], ["dog", "train", 3], ["bird", "test", 2]].map(([name, split, value], index) => ({ cursor: index + 1, timestamp: "2026-08-29T10:00:00Z", values: { category: name, split, value } }));
const other = { attempt_id: "attempt", name: "runs", subtype: "table", columns: [{ name: "host", type: "string" as const }], items: [{ cursor: 9, timestamp: "2026-08-29T10:00:00Z", values: { host: "node-1" } }], total: 1 };
const table = { attempt_id: "attempt", name: "classes", subtype: "categorical", columns: [{ name: "category", type: "string" as const }, { name: "split", type: "string" as const }, { name: "value", type: "number" as const }], items: rows, total: rows.length };
const metric = (name: string) => ({ kind: "metric" as const, name, title: name, unit: "", points: [0, 1, 2, 3].map(index => ({ timestamp: 1e12 + index * 60e3, step: index * 10, value: index })) });
const widget = (id: string, type: DashboardWidgetType, sources: DashboardWidget["sources"], x: number, y: number, extra: Partial<DashboardWidget> = {}): DashboardWidget => ({ id, type, title: id, size: { columns: 4, rows: 3 }, position: { x, y }, grid_columns: 12, sources, ...extra });
const classes = [{ kind: "table" as const, name: "classes" }], losses = [{ kind: "metric" as const, name: "loss" }, { kind: "metric" as const, name: "accuracy" }];
const widgets = [
  widget("splits", "slicer", classes, 0, 0, { table_columns: ["split"] }), widget("composition", "pie_chart", classes, 4, 0, { table_columns: ["category", "value"] }), widget("records", "data_grid", classes, 8, 0),
  widget("hosts", "data_grid", [{ kind: "table", name: "runs" }], 0, 3), widget("training", "lineplot", losses, 4, 3, { x_axis: "step" }), widget("progress", "barplot", [losses[0]], 8, 3, { x_axis: "step" }),
  widget("steps", "slicer", losses, 0, 6, { slicer_dimension: "step" }), widget("latest", "kpi", [losses[0]], 4, 6),
];

function show(props: Partial<React.ComponentProps<typeof ObservabilityDashboard>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const node = (extra = {}) => <QueryClientProvider client={client}><TooltipProvider><ObservabilityDashboard jobID="job" attemptID="attempt" ready numericSources={[metric("loss"), metric("accuracy")]} matrices={[]} markers={[]} initialWidgets={widgets} {...props} {...extra}/></TooltipProvider></QueryClientProvider>;
  const view = render(node());
  return (extra: object) => view.rerender(node(extra));
}
const tile = (id: string) => within(document.querySelector<HTMLElement>(`[data-widget-id="${id}"]`)!);
const records = async (count: number, id = "records") => waitFor(() => expect(tile(id).getAllByRole("row").length - 1).toBe(count));

describe("dashboard cross-filtering", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    Element.prototype.scrollIntoView = () => undefined;
    configureOfflineDashboardSnapshot({ attemptID: "attempt", tables: { classes: table, runs: other }, logFragments: [] });
  });
  afterEach(() => { cleanup(); clearOfflineDashboardSnapshot(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("filters every widget with the column from a slicer, and leaves the others alone", async () => {
    const user = userEvent.setup(), requests = vi.spyOn(api, "table");
    show();
    await records(4);
    await tile("splits").findByRole("checkbox", { name: /train/ });
    requests.mockClear();
    await user.click(tile("splits").getByRole("checkbox", { name: /train/ }));
    await records(2);
    await waitFor(() => expect(tile("composition").getByRole("img", { name: /^Pie chart/ }).querySelectorAll("path")).toHaveLength(2));
    // One request per affected table widget, none for the unrelated table.
    expect(requests.mock.calls.map(call => call[2])).toEqual(["classes", "classes"]);
    expect(tile("hosts").getByText("node-1")).toBeTruthy();
    expect(tile("hosts").getByText("The active filters do not apply to this widget.")).toBeTruthy();
    expect(tile("records").queryByText("The active filters do not apply to this widget.")).toBeNull();
    // The slicer still offers the value it filtered out.
    await user.click(tile("splits").getByRole("checkbox", { name: /test/ }));
    await records(4);
    expect(within(screen.getByRole("group", { name: "Active filters" })).getByText("train, test")).toBeTruthy();
  });

  it("cross-filters from a chart with the mouse and the keyboard, and combines filters", async () => {
    const user = userEvent.setup();
    show();
    await records(4);
    const slices = await waitFor(() => { const found = tile("composition").getByRole("img", { name: /^Pie chart/ }).querySelectorAll("path"); expect(found).toHaveLength(3); return found; });
    fireEvent.click(slices[0]);
    await records(2);
    // The chart itself keeps every slice and highlights the chosen one.
    expect(tile("composition").getByRole("img", { name: /^Pie chart/ }).querySelectorAll("path")).toHaveLength(3);
    expect(tile("composition").getByRole("img", { name: /^Pie chart/ }).querySelectorAll("path[data-selected]")).toHaveLength(1);
    const keys = tile("composition").getByRole("listbox", { name: "Filter dashboard by category" });
    keys.focus();
    await user.keyboard("{ArrowRight}{Control>}{Enter}{/Control}");
    expect(within(keys).getAllByRole("option", { selected: true }).map(item => item.textContent)).toEqual(["cat", "dog"]);
    await records(3);
    await user.click(tile("splits").getByRole("checkbox", { name: /test/ }));
    await records(1);
    await user.click(screen.getByRole("button", { name: "Clear category filter" }));
    await records(2);
    await user.click(screen.getByRole("button", { name: "Clear all" }));
    await records(4);
    expect(screen.queryByRole("group", { name: "Active filters" })).toBeNull();
  });

  it("applies series and step selections to the time-based charts only", async () => {
    const user = userEvent.setup();
    show();
    await user.click(await tile("training").findByRole("button", { name: "training legend" }));
    await user.click(tile("training").getByRole("button", { name: /accuracy/ }));
    expect(tile("training").getByRole("button", { name: /accuracy/ }).getAttribute("aria-pressed")).toBe("true");
    expect(tile("training").getByRole("img", { name: /8 points/ })).toBeTruthy();
    expect(tile("progress").getByText("The active filters do not apply to this widget.")).toBeTruthy();
    await user.type(tile("steps").getByLabelText("From"), "10");
    await user.type(tile("steps").getByLabelText("To"), "20{Enter}");
    expect(tile("training").getByRole("img", { name: /4 points/ })).toBeTruthy();
    expect(tile("progress").getByRole("img", { name: /2 points/ })).toBeTruthy();
    // A figure follows the steps too: its last value is now the one of step 20.
    expect(tile("latest").getByRole("region", { name: "latest: 2" })).toBeTruthy();
    expect(screen.getAllByRole("status").some(item => item.textContent === "2 active filters: Series accuracy; Step 10 – 20")).toBe(true);
    await user.clear(tile("steps").getByLabelText("To"));
    await user.type(tile("steps").getByLabelText("To"), "5{Enter}");
    expect(tile("steps").getByRole("alert").textContent).toContain("must not be greater");
    expect(tile("progress").getByRole("img", { name: /2 points/ })).toBeTruthy();
  });

  it("filters from a cell of the data grid", async () => {
    const user = userEvent.setup();
    show();
    await records(4);
    await user.click(tile("records").getAllByRole("button", { name: "dog" })[0]);
    await waitFor(() => expect(tile("composition").getByRole("img", { name: /^Pie chart/ }).querySelectorAll("path")).toHaveLength(1));
    // The grid it came from keeps its rows and marks the value.
    await records(4);
    expect(tile("records").getByRole("button", { name: "dog", pressed: true })).toBeTruthy();
    await user.click(tile("records").getByRole("button", { name: "dog" }));
    expect(screen.queryByRole("group", { name: "Active filters" })).toBeNull();
  });

  it("drops the selection when the attempt changes and ignores it while editing", async () => {
    const user = userEvent.setup(), rerender = show();
    await user.click(await tile("splits").findByRole("checkbox", { name: /train/ }));
    await records(2);
    rerender({ editMode: true });
    await records(4);
    expect(screen.queryByRole("group", { name: "Active filters" })).toBeNull();
    rerender({ editMode: false });
    await records(2);
    await act(async () => rerender({ attemptID: "another" }));
    expect(screen.queryByRole("group", { name: "Active filters" })).toBeNull();
  });
});
