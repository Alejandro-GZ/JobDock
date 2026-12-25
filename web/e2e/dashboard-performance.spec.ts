import { writeFileSync } from "node:fs";
import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { installFixtures, now } from "./ui-fixtures";

/**
 * Large dashboards against a mocked API: only the browser's work is measured.
 * Run it on an idle computer with `npm run build && npm run test:perf`.
 *
 * 40 widgets is already a busy dashboard and has to feel immediate. 64 is the most a dashboard
 * can hold (maxDashboardWidgets), so its limits only catch something going badly wrong.
 */
const limits = {
  20: { render: 2000, frame: 50, block: 200, apply: 1500, memory: 120 },
  40: { render: 3000, frame: 67, block: 300, apply: 2500, memory: 180 },
  64: { render: 8000, frame: 200, block: 1000, apply: 6000, memory: 400 },
} as const;
const points = 500, start = Date.parse(now) - points * 1000;
const series = ["loss", "accuracy", "throughput"].map((name, offset) => ({ name, unit: "", last: 1, min: 0, max: 1, sample_count: points, points: Array.from({ length: points }, (_, index) => ({ captured_at: new Date(start + index * 1000).toISOString(), step: index, value: Math.abs(Math.sin(index / 40 + offset)), sample_count: 1 })) }));
const rows = Array.from({ length: 200 }, (_, index) => ({ cursor: index + 1, timestamp: now, values: { label: `class ${index % 6}`, score: (index * 37 % 100) / 100, target: (index * 53 % 100) / 100 } }));
const metric = (name: string) => ({ kind: "metric", name }), table = [{ kind: "table", name: "predictions" }];
const kinds = [
  { type: "kpi", sources: [metric("loss")] }, { type: "lineplot", sources: series.map(item => metric(item.name)) }, { type: "data_grid", sources: table }, { type: "area_chart", sources: [metric("accuracy")] },
  { type: "donut_chart", sources: table, table_columns: ["label", "score"] }, { type: "barplot", sources: [metric("throughput")] }, { type: "histogram", sources: [{ kind: "distribution", name: "weights" }] }, { type: "gauge", sources: [metric("accuracy")] },
];
const widgetsFor = (count: number, prefix: string, shift = 0) => Array.from({ length: count }, (_, index) => ({ id: `${prefix}-${index}`, title: `Widget ${index}`, grid_columns: 12, size: { columns: 3, rows: 4 }, position: { x: index % 4 * 3, y: Math.floor(index / 4) * 4 }, ...kinds[(index + shift) % kinds.length] }));

type Frames = { p50: number; p95: number; block: number };
/** Frame gaps and the longest main thread task while `work` runs. */
async function frames(page: Page, work: () => Promise<void>): Promise<Frames> {
  await page.evaluate(() => (window as unknown as { startFrames: () => void }).startFrames());
  await work();
  return page.evaluate(() => (window as unknown as { stopFrames: () => Frames }).stopFrames());
}
async function heap(cdp: CDPSession) {
  await cdp.send("HeapProfiler.collectGarbage");
  const { usedSize } = await cdp.send("Runtime.getHeapUsage");
  return usedSize / 1024 / 1024;
}

for (const count of [20, 40, 64] as const) {
  test(`Dashboard with ${count} widgets`, async ({ page }, info) => {
    // Before the fixtures, which replace the page's clock with a fixed one.
    await page.addInitScript(() => {
      const now = performance.now.bind(performance), raf = requestAnimationFrame.bind(window);
      let running = false, last = 0, gaps: number[] = [], block = 0;
      const tick = () => { if (!running) return; const at = now(); gaps.push(at - last); last = at; raf(tick); };
      new PerformanceObserver(list => { for (const entry of list.getEntries()) block = Math.max(block, entry.duration); }).observe({ entryTypes: ["longtask"] });
      Object.assign(window, {
        clock: now,
        startFrames: () => { running = true; gaps = []; block = 0; last = now(); raf(tick); },
        stopFrames: () => { running = false; const sorted = [...gaps].sort((a, b) => a - b), at = (part: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))] ?? 0); return { p50: at(.5), p95: at(.95), block: Math.round(block) }; },
      });
    });
    await installFixtures(page);
    let saved = { id: "dashboard-1", name: "Large", sort_order: 0, is_default: true, created_at: now, updated_at: now, schema_version: 1, compatibility: "compatible", widgets: widgetsFor(count, "saved") };
    const replacement = widgetsFor(count, "template", 3);
    await page.route("**/api/v1/jobs/job-1/dashboards/dashboard-1", route => { if (route.request().method() === "PUT") saved = { ...saved, ...route.request().postDataJSON() }; return route.fulfill({ json: saved }); });
    await page.route("**/api/v1/jobs/job-1/metrics?*", route => route.fulfill({ json: { attempt_id: "attempt-1", cursor: 1, series } }));
    await page.route("**/api/v1/jobs/job-1/metrics/catalog*", route => route.fulfill({ json: { attempt_id: "attempt-1", items: series.map(item => ({ name: item.name, type: "metric", declared: false, observed: true })) } }));
    await page.route("**/api/v1/jobs/job-1/distributions*", route => route.fulfill({ json: { items: [{ id: 1, name: "weights", group: "default", timestamp: now, samples: Array.from({ length: 200 }, (_, index) => index % 20), density: [], bins: Array.from({ length: 20 }, (_, index) => ({ lower: index, upper: index + 1, count: index % 7 + 1 })), summary: { count: 200, min: 0, q1: 5, median: 10, q3: 15, max: 20, mean: 10, whisker_low: 0, whisker_high: 20, outliers: [] } }] } }));
    await page.route("**/api/v1/jobs/job-1/tables**", route => route.fulfill({ json: { attempt_id: "attempt-1", name: "predictions", subtype: "categorical", columns: [{ name: "label", type: "string" }, { name: "score", type: "number" }, { name: "target", type: "number" }], items: rows, total: rows.length } }));
    const template = { id: "large", name: "Large template", description: "", category: "general", schema_version: 1, version: 1, widgets: [] };
    await page.route("**/api/v1/dashboard/templates", route => route.fulfill({ json: { items: [template] } }));
    await page.route("**/api/v1/jobs/job-1/dashboard/templates/matches*", route => route.fulfill({ json: { items: [{ template_id: "large", compatibility: "compatible", applicable: true, missing_required: 0, ambiguous_sources: 0 }] } }));
    await page.route("**/api/v1/jobs/job-1/dashboard/templates/resolve*", route => route.fulfill({ json: { template_id: "large", schema_version: 1, template_version: 1, attempt_id: "attempt-1", compatibility: "compatible", widgets: replacement, widget_results: [], slot_results: [] } }));
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    const cdp = await page.context().newCDPSession(page);
    const since = async (from: number) => Math.round(await page.evaluate(() => (window as unknown as { clock: () => number }).clock()) - from), clock = () => page.evaluate(() => (window as unknown as { clock: () => number }).clock());
    /** Every tile is there and none is still loading. */
    const settled = (prefix: string) => page.waitForFunction(({ prefix, count }) => document.querySelectorAll(`[data-widget-id^="${prefix}-"]`).length === count && !document.querySelector("[data-dashboard-canvas] [role=status][aria-label^=Loading]"), { prefix, count }, { polling: "raf", timeout: 30_000 });

    await page.goto("/jobs/job-1");
    const metrics = page.getByRole("tab", { name: "Metrics", exact: true });
    await expect(metrics).toBeEnabled();
    let from = await clock();
    await metrics.click();
    await settled("saved");
    const render = await since(from), memory = await heap(cdp);

    await page.getByRole("button", { name: "Edit dashboard", exact: true }).click();
    const tile = page.locator('[data-widget-id="saved-0"]'), box = (await tile.boundingBox())!;
    await tile.hover();
    const pull = (x: number, y: number, dx: number, dy: number) => frames(page, async () => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let step = 1; step <= 40; step++) await page.mouse.move(x + dx * step / 40, y + dy * step / 40);
      await page.mouse.up();
    });
    const drag = await pull(box.x + box.width / 2, box.y + box.height / 2, 420, 260);
    const grown = (await tile.boundingBox())!, resize = await pull(grown.x + grown.width - 6, grown.y + grown.height - 6, 260, 180);
    await expect(tile).not.toHaveAttribute("data-size", "3x4");

    await page.getByRole("button", { name: "Templates", exact: true }).click();
    await page.getByRole("button", { name: "Apply template", exact: true }).click();
    from = await clock();
    await page.getByRole("button", { name: "Replace dashboard", exact: true }).click();
    await settled("template");
    const apply = await since(from);

    expect(errors).toEqual([]);
    const result = { widgets: count, render_ms: render, memory_mb: Math.round(memory), drag, resize, apply_ms: apply };
    console.log(JSON.stringify(result));
    writeFileSync(info.outputPath("result.json"), JSON.stringify(result, null, 2));
    const limit = limits[count];
    expect.soft(render, "initial render (ms)").toBeLessThan(limit.render);
    expect.soft(memory, "heap after rendering (MB)").toBeLessThan(limit.memory);
    for (const [name, value] of Object.entries({ drag, resize })) {
      expect.soft(value.p95, `${name}: p95 frame (ms)`).toBeLessThan(limit.frame);
      expect.soft(value.block, `${name}: longest task (ms)`).toBeLessThan(limit.block);
    }
    expect.soft(apply, "template apply (ms)").toBeLessThan(limit.apply);
  });
}
