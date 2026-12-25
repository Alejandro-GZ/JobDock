import { expect, test } from "@playwright/test";
import { installFixtures, now } from "./ui-fixtures";

const rows = [["cat", "train", 40], ["cat", "test", 12], ["dog", "train", 30], ["bird", "test", 18]].map(([category, split, value], index) => ({ cursor: index + 1, timestamp: now, values: { category, split, value } }));
const columns = [{ name: "category", type: "string" }, { name: "split", type: "string" }, { name: "value", type: "number" }];
const start = Date.parse(now) - 3600e3;
const series = ["loss", "accuracy"].map((name, offset) => ({ name, unit: "", last: 1, min: 0, max: 1, sample_count: 21, points: Array.from({ length: 21 }, (_, index) => ({ captured_at: new Date(start + index * 60e3).toISOString(), step: index * 10, value: offset ? index / 20 : 1 - index / 20, sample_count: 1 })) }));
const place = (id: string, type: string, x: number, y: number, sources: object[], extra = {}) => ({ id, type, title: id, grid_columns: 12, size: { columns: 4, rows: 4 }, position: { x, y }, sources, ...extra });
const table = [{ kind: "table", name: "predictions" }], metrics = [{ kind: "metric", name: "loss" }, { kind: "metric", name: "accuracy" }];
const widgets = [
  place("Split", "slicer", 0, 0, table, { table_columns: ["split"] }), place("Classes", "donut_chart", 4, 0, table, { table_columns: ["category", "value"] }), place("Records", "data_grid", 8, 0, table),
  place("Training", "lineplot", 0, 4, metrics, { x_axis: "step" }), place("Loss", "area_chart", 4, 4, metrics.slice(0, 1), { x_axis: "step" }), place("Steps", "slicer", 8, 4, metrics, { slicer_dimension: "step" }),
];

test("Dashboard cross-filtering", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const unexpected = await installFixtures(page), errors: string[] = [], tableQueries: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const dashboard = { id: "dashboard-1", name: "Filters", sort_order: 0, is_default: true, created_at: now, updated_at: now, schema_version: 1, widgets, compatibility: "compatible" };
  await page.route("**/api/v1/jobs/job-1/dashboards/dashboard-1", route => route.fulfill({ json: dashboard }));
  await page.route("**/api/v1/jobs/job-1/metrics?*", route => route.fulfill({ json: { attempt_id: "attempt-1", cursor: 0, series } }));
  await page.route("**/api/v1/jobs/job-1/metrics/catalog*", route => route.fulfill({ json: { attempt_id: "attempt-1", items: series.map(item => ({ name: item.name, type: "metric", declared: false, observed: true })) } }));
  await page.route("**/api/v1/jobs/job-1/tables**", route => {
    const url = new URL(route.request().url()), chosen = new Map<string, string[]>();
    for (const raw of url.searchParams.getAll("any")) { const [name, value] = raw.split("="); chosen.set(name, [...chosen.get(name) ?? [], value]); }
    const items = rows.filter(row => [...chosen].every(([name, values]) => values.includes(String(row.values[name as keyof typeof row.values]))));
    if (url.pathname.endsWith("/values")) {
      const column = url.searchParams.get("column") as "split", counts = new Map<string, number>();
      for (const row of items) counts.set(String(row.values[column]), (counts.get(String(row.values[column])) ?? 0) + 1);
      return route.fulfill({ json: { attempt_id: "attempt-1", name: "predictions", column, type: "string", total: counts.size, items: [...counts].map(([value, count]) => ({ value, count })) } });
    }
    if (url.searchParams.get("limit") !== "1") tableQueries.push(url.search);
    return route.fulfill({ json: { attempt_id: "attempt-1", name: "predictions", subtype: "categorical", columns, items, total: items.length, filtered_by: [...chosen.keys()] } });
  });
  await page.goto("/jobs/job-1");
  await page.getByRole("tab", { name: "Metrics", exact: true }).click();
  const tile = (id: string) => page.locator(`[data-widget-id="${id}"]`), records = tile("Records").getByRole("row"), active = page.getByRole("group", { name: "Active filters" });
  await expect(records).toHaveCount(5);

  // Slicer: one request for each of the two widgets it reaches.
  tableQueries.length = 0;
  await tile("Split").getByRole("checkbox", { name: /train/ }).check();
  await expect(records).toHaveCount(3);
  await expect(tile("Classes").locator("svg[role=img] path")).toHaveCount(2);
  expect(tableQueries).toHaveLength(2);
  await expect(tile("Training").getByRole("note")).toHaveCount(1);

  // A slice of the donut narrows further; clearing the slicer keeps it.
  const slice = tile("Classes").locator("svg[role=img] path").first();
  await expect(async () => { const edge = (await slice.boundingBox())!; await slice.click({ position: { x: edge.width - 6, y: edge.height / 2 }, timeout: 500 }); }).toPass();
  await expect(records).toHaveCount(2);
  await active.getByRole("button", { name: "Clear split filter" }).click();
  await expect(records).toHaveCount(3);
  await page.screenshot({ path: info.outputPath("category.png") });

  // Dragging over the plot selects steps, and highlights them there.
  const plot = tile("Training").locator("svg[role=img]"), box = (await plot.boundingBox())!, area = { left: box.x + 58, width: box.width - 58 - 18, y: box.y + box.height / 2 };
  await page.mouse.move(area.left + area.width * .25, area.y);
  await page.mouse.down();
  await page.mouse.move(area.left + area.width * .5, area.y, { steps: 5 });
  await page.mouse.up();
  await expect(active.getByText(/^(50|51) – (99|100)$/)).toBeVisible();
  await expect(plot.locator("[data-filter-window]")).toHaveCount(1);
  await expect(plot).toHaveAccessibleName(/42 points/);
  await expect(tile("Loss").locator("svg[role=img]")).toHaveAccessibleName(/with [56] points/);
  await expect(tile("Steps").getByLabel("From")).toHaveValue(/^5[01]$/);
  await page.screenshot({ path: info.outputPath("window.png") });

  // The same without a mouse: extend the steps, then add a category from the chart.
  await tile("Steps").getByLabel("To", { exact: true }).fill("150");
  await page.keyboard.press("Enter");
  await expect(tile("Loss").locator("svg[role=img]")).toHaveAccessibleName(/with 1[01] points/);
  const keys = tile("Classes").getByRole("listbox", { name: "Filter dashboard by category" });
  await keys.focus();
  await expect(keys).toHaveCSS("opacity", "1");
  await page.screenshot({ path: info.outputPath("keyboard.png") });
  await page.keyboard.press("End");
  await page.keyboard.press("Control+Enter");
  await expect(records).toHaveCount(4);

  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(active).toHaveCount(0);
  await expect(records).toHaveCount(5);
  await expect(tile("Loss").locator("svg[role=img]")).toHaveAccessibleName(/21 points/);
  expect(errors).toEqual([]);
  expect(unexpected).toEqual([]);
});
