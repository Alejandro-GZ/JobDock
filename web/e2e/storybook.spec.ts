import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";

async function audit(page: Page) {
  const results = await new AxeBuilder({ page }).include("[data-story-surface]").include('[role="dialog"]').include('[role="alertdialog"]').include('[role="menu"]').include('[role="tooltip"]').analyze();
  await test.info().attach("accessibility", { body: JSON.stringify(results, null, 2), contentType: "application/json" });
  expect(results.violations.map(({ id, impact, nodes }) => ({ id, impact, nodes: nodes.map(node => ({ target: node.target, summary: node.failureSummary })) }))).toEqual([]);
}

// Discover every built story so new variants automatically join the smoke suite.
const index = JSON.parse(readFileSync(new URL("../storybook-static/index.json", import.meta.url), "utf8")) as { entries: Record<string, { id: string; type: string }> };
const failures = new WeakMap<Page, string[]>();
const expectedFailures = new WeakMap<Page, number>();
test.beforeEach(async ({ page }, info) => {
  const errors: string[] = [];
  failures.set(page, errors);
  page.on("pageerror", error => errors.push(error.message));
  // Only the explicit error fixture may produce the browser's HTTP 503 diagnostic.
  page.on("console", message => {
    if (message.type() !== "error") return;
    if (/^widgets-(datagridwidget|featureimportancewidget|regressiondiagnosticswidget|evaluationcurvewidget|projectionscatterwidget)--error$/.test(info.title) && /^Failed to load resource: the server responded with a status of 503/.test(message.text())) return;
    errors.push(message.text());
  });
  page.on("response", response => {
    if (new URL(response.url()).pathname.startsWith("/api/") && !response.fromServiceWorker()) errors.push(`API escaped MSW: ${response.url()}`);
    if (response.status() === 503 && new URL(response.url()).searchParams.get("name") === "fixture-error") expectedFailures.set(page, (expectedFailures.get(page) ?? 0) + 1);
  });
});
test.afterEach(async ({ page }) => { expect(failures.get(page)).toEqual([]); });

async function open(page: Page, id: string, theme: string) {
  await page.goto(`/iframe.html?id=${id}&viewMode=story&a11yRunner=playwright&globals=theme:${theme}`);
  await expect(page.locator("[data-story-surface]")).toBeVisible();
  await expect(page.locator("html")).toHaveClass(new RegExp(theme));
  if (!id.endsWith("--loading")) await expect(page.locator("[data-story-surface] .animate-pulse")).toHaveCount(0);
}

for (const [story, label, baseline] of [["multiple-models", "ROC curve", true], ["pr-fixture", "Precision–Recall curve", false], ["calibration-fixture", "Calibration curve", true]] as const) {
  test(`Evaluation curve ${story} tooltip, legend and mobile resize`, async ({ page }, info) => {
    await open(page, `widgets-evaluationcurvewidget--${story}`, info.project.name);
    const chart = page.getByRole("img", { name: label, exact: true });
    await expect(chart.locator("svg")).toBeVisible();
    const diagonal = chart.locator('svg path[stroke-dasharray]');
    if (baseline) await expect(diagonal).not.toHaveCount(0);
    else await expect(diagonal).toHaveCount(0);
    // ECharts symbols are paths with a transform; the fixture has 21 points.
    const symbols = chart.locator('svg path[transform][fill]:not([fill="none"])');
    await expect(symbols.first()).toBeVisible();
    await symbols.nth(10).hover({ force: true });
    const tooltip = chart.locator(".evaluation-curve-tooltip");
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText("Classifier");
    await expect(tooltip).toContainText("Threshold:");
    await page.screenshot({ path: info.outputPath("evaluation-tooltip.png"), fullPage: true });
    const legend = page.getByRole("group", { name: "Curve legend and summaries" });
    if (story !== "calibration-fixture") await expect(legend).toContainText("auc");
    const toggle = legend.getByRole("button").first();
    await toggle.focus();
    await page.keyboard.press("Space");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Space");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => (await chart.locator("svg").boundingBox())!.width).toBeLessThan(390);
    await expect(legend).toBeVisible();
    await audit(page);
    await page.screenshot({ path: info.outputPath("evaluation-mobile.png"), fullPage: true });
  });
}

test("EChart JobDock theme follows app, system and CSS overrides without replacing instances", async ({ page }, info) => {
  await open(page, "charts-echart--job-dock-theme", info.project.name);
  const svg = page.getByRole("img", { name: "Themed SVG" });
  const canvas = page.getByRole("img", { name: "Themed canvas" });
  await expect(svg.locator("svg")).toBeVisible();
  const svgId = await svg.getAttribute("_echarts_instance_");
  const canvasId = await canvas.getAttribute("_echarts_instance_");
  const fills = () => svg.locator("svg path").evaluateAll(paths => paths.map(path => path.getAttribute("fill")));
  const pixel = () => canvas.locator("canvas").first().evaluate((element: HTMLCanvasElement) => [...element.getContext("2d")!.getImageData(0, 0, 1, 1).data]);
  await page.getByRole("button", { name: "Light", exact: true }).click();
  await expect.poll(pixel).toEqual([255, 255, 255, 255]);
  const lightFills = await fills();
  const hover = async () => { const box = (await svg.boundingBox())!; await page.mouse.move(box.x + box.width / 2, box.y + 140); };
  await hover();
  const tooltip = svg.locator(".echart-theme-tooltip");
  await expect(tooltip).toBeVisible();
  const lightTooltip = await tooltip.evaluate(el => getComputedStyle(el).backgroundColor);
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await expect.poll(pixel).not.toEqual([255, 255, 255, 255]);
  await expect.poll(fills).not.toEqual(lightFills);
  await hover();
  await expect(tooltip).toBeVisible();
  await expect.poll(() => tooltip.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe(lightTooltip);
  await expect(svg).toHaveAttribute("_echarts_instance_", svgId!);
  await expect(canvas).toHaveAttribute("_echarts_instance_", canvasId!);
  await page.getByRole("button", { name: "System", exact: true }).click();
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveClass(/light/);
  await expect.poll(fills).toEqual(lightFills);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect.poll(fills).not.toEqual(lightFills);
  await page.locator("html").evaluate(el => (el as HTMLElement).style.setProperty("--chart-1", "#8a2be2"));
  await expect.poll(fills).toContain("rgb(138,43,226)");
  await expect(svg).toHaveAttribute("_echarts_instance_", svgId!);
  await audit(page);
  await page.screenshot({ path: info.outputPath("jobdock-echarts-theme.png"), fullPage: true });
});

test("EChart lifecycle initializes hidden panels, updates, resizes and remounts", async ({ page }, info) => {
  await open(page, "charts-echart--lifecycle", info.project.name);
  const chart = page.getByRole("img", { name: "Lifecycle preview" });
  await expect(chart).not.toBeVisible();
  await page.getByRole("button", { name: "Toggle visibility" }).click();
  await expect(chart.locator("svg")).toBeVisible();
  await page.getByRole("button", { name: "Update option" }).click();
  await expect(chart).toContainText("Updated preview");
  await page.getByRole("button", { name: "Toggle theme" }).click();
  await expect(chart).toContainText("Updated preview");
  await expect(chart.locator("svg")).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Toggle loading" }).click();
  await expect(page.getByRole("status")).toHaveText("Loading chart");
  await page.getByRole("button", { name: "Toggle loading" }).click();
  await expect(page.getByRole("status")).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 700 });
  await expect.poll(async () => (await chart.locator("svg").boundingBox())!.width).toBeLessThan(320);
  await page.getByRole("button", { name: "Toggle mount" }).click();
  await expect(chart).toHaveCount(0);
  await page.getByRole("button", { name: "Toggle mount" }).click();
  await expect(chart.locator("svg")).toBeVisible();
  await expect(chart).toContainText("Updated preview");
  await audit(page);
  await page.screenshot({ path: info.outputPath("echart-mobile.png"), fullPage: true });
});

for (const kind of ["line", "area", "bar", "scatter"]) {
  test(`Simple chart ${kind} tooltip, keyboard and resize`, async ({ page }, info) => {
    await open(page, `charts-simplecharts--${kind}`, info.project.name);
    const chart = page.getByRole("region", { name: "Latency by step" });
    await expect(chart.getByText("Latency (ms)", { exact: true })).toBeVisible();
    await expect(chart.locator(".recharts-legend-wrapper")).toContainText("Training");
    const surface = chart.locator("svg.recharts-surface");
    await surface.focus();
    await page.keyboard.press("ArrowRight");
    const tooltip = chart.locator(".recharts-tooltip-wrapper");
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText("ms");
    await expect(tooltip).toContainText(/Training|Validation/);
    await audit(page);
    await page.screenshot({ path: info.outputPath("chart-desktop.png"), fullPage: true });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 320, height: 700 });
    await expect.poll(async () => (await surface.boundingBox())!.width).toBeLessThan(320);
    await page.screenshot({ path: info.outputPath("chart-mobile.png"), fullPage: true });
    await expect(tooltip).not.toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(tooltip).toBeVisible();
    await expect.poll(() => chart.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await audit(page);
    await page.screenshot({ path: info.outputPath("chart-mobile.png"), fullPage: true });
  });
}

for (const sizing of ["fixed", "dynamic"]) {
  test(`Virtual table ${sizing} bounds rows, scrolls and resizes`, async ({ page }, info) => {
    await open(page, `tables-datatable--virtual-${sizing}`, info.project.name);
    const area = page.getByRole("region", { name: "Experiments scroll area" });
    const rows = area.locator("tbody tr[data-index]");
    await expect(rows.first()).toHaveAttribute("data-index", "0");
    expect(await rows.count()).toBeLessThan(60);
    const scrolling = await area.evaluate(async el => {
      const durations: number[] = [];
      let maxRows = 0;
      for (let step = 1; step <= 20; step++) {
        const start = performance.now();
        el.scrollTop = (el.scrollHeight - el.clientHeight) * step / 20;
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        durations.push(performance.now() - start);
        maxRows = Math.max(maxRows, el.querySelectorAll("tbody tr[data-index]").length);
      }
      return { maxRows, maxTwoFrameMs: Math.max(...durations), averageTwoFrameMs: durations.reduce((a,b) => a+b, 0) / durations.length };
    });
    expect(scrolling.maxRows).toBeLessThan(60);
    await test.info().attach("virtual-scroll-measurement", { body: JSON.stringify(scrolling), contentType: "application/json" });
    await area.evaluate(el => { el.scrollTop = 0; });
    await expect(rows.first()).toHaveAttribute("data-index", "0");
    await area.focus();
    await page.keyboard.press("PageDown");
    await expect.poll(() => area.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    // Let the browser finish keyboard smooth scrolling before absolute jumps.
    await area.evaluate(el => new Promise<void>(resolve => {
      let previous = el.scrollTop, stable = 0;
      const timer = setInterval(() => {
        stable = el.scrollTop === previous ? stable + 1 : 0;
        previous = el.scrollTop;
        if (stable >= 3) { clearInterval(timer); resolve(); }
      }, 50);
    }));
    await area.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(area.getByRole("cell", { name: "Record 5000", exact: true })).toBeVisible();
    expect(await rows.count()).toBeLessThan(60);
    const header = await area.locator("thead").boundingBox(), box = await area.boundingBox();
    expect(Math.abs(header!.y - box!.y)).toBeLessThan(2);
    await page.setViewportSize({ width: 390, height: 844 });
    await area.evaluate(el => { el.style.maxHeight = "280px"; });
    await expect.poll(() => area.evaluate(el => el.clientHeight)).toBe(280);
    // Rewrapped rows are remeasured after the resize, which can shift one absolute jump.
    await expect(async () => {
      await area.evaluate(el => { el.scrollTop = 0; });
      await expect(rows.first()).toHaveAttribute("data-index", "0", { timeout: 500 });
    }).toPass({ timeout: 5000 });
    // Native table flow must remain contiguous after dynamic wrapping/measurement.
    const bounds = await rows.evaluateAll(elements => elements.map(el => ({ top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom })));
    for (let i = 1; i < bounds.length; i++) expect(Math.abs(bounds[i].top - bounds[i-1].bottom)).toBeLessThan(2);
    if (sizing === "fixed") {
      await page.getByLabel("Filter name").fill("4999");
      await expect(area.locator("tbody")).not.toHaveAttribute("data-virtualized");
      await expect(area.getByRole("cell", { name: "Record 4999", exact: true })).toBeVisible();
      await page.getByLabel("Filter name").fill("");
      await expect(rows.first()).toHaveAttribute("data-index", "0");
    }
    await audit(page);
    await page.screenshot({ path: info.outputPath("virtual-mobile.png"), fullPage: true });
  });
}

for (const mode of ["client", "server"]) {
  test(`DataTable ${mode} controls work on mobile`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, `tables-datatable--${mode}`, info.project.name);
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByText("Page 2 of 3", { exact: true })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Experiment 11", exact: true })).toBeVisible();
    await page.getByLabel("Filter name").fill("27");
    await expect(page.getByText("Page 1 of 1", { exact: true })).toBeVisible();
    await expect(page.locator("[data-story-surface] tbody tr")).toHaveCount(1);
    await page.getByLabel("Filter name").fill("");
    await page.getByRole("button", { name: "Score", exact: true }).click();
    await expect(page.getByRole("columnheader", { name: "Score" })).toHaveAttribute("aria-sort", "descending");
    await expect(page.locator("[data-story-surface] tbody tr").first()).toContainText("Experiment 24");
    await page.getByLabel("Show score").uncheck();
    await expect(page.getByRole("columnheader", { name: "Score" })).toHaveCount(0);
    await audit(page);
    await page.screenshot({ path: info.outputPath("table-mobile.png"), fullPage: true });
  });
}

for (const entry of Object.values(index.entries).filter(entry => entry.type === "story")) {
  test(entry.id, async ({ page }, info) => {
    await open(page, entry.id, info.project.name);
    const surface = page.locator("[data-story-surface]");
    if (/^widgets-projectionscatterwidget--(loading|empty|error)$/.test(entry.id)) {
      if (entry.id.endsWith("--loading")) await expect(surface.getByRole("status", { name: "Loading chart" })).toBeVisible();
      else if (entry.id.endsWith("--error")) { await expect(surface.getByRole("alert")).toHaveText("Chart data could not be loaded."); expect(expectedFailures.get(page)).toBe(1); }
      else await expect(surface.getByRole("status")).toHaveText("No projected points.");
      await audit(page); return;
    }
    if (entry.id === "widgets-distributionwidget--empty") {
      await expect(surface.getByRole("status")).toHaveText("No compatible distribution data.");
      await audit(page);
      return;
    }
    if (/^widgets-evaluationcurvewidget--(loading|empty|error)$/.test(entry.id)) {
      if (entry.id.endsWith("--loading")) await expect(surface.getByRole("status", { name: "Loading chart" })).toBeVisible();
      else if (entry.id.endsWith("--error")) { await expect(surface.getByRole("alert")).toHaveText("Chart data could not be loaded."); expect(expectedFailures.get(page)).toBe(1); }
      else await expect(surface.getByRole("status")).toHaveText("No compatible curve points.");
      await audit(page);
      return;
    }
    if (/^widgets-(featureimportancewidget|regressiondiagnosticswidget)--(loading|empty|error)$/.test(entry.id)) {
      if (entry.id.endsWith("--loading")) await expect(surface.getByRole("status", {name:"Loading chart"})).toBeVisible();
      else if (entry.id.endsWith("--error")) { await expect(surface.getByRole("alert")).toHaveText("Chart data could not be loaded."); expect(expectedFailures.get(page)).toBe(1); }
      else await expect(surface.getByRole("status")).toHaveText(entry.id.includes("featureimportance") ? "No feature importance values." : "No regression observations.");
      await audit(page);
      return;
    }
    if (entry.id.startsWith("charts-echart--")) {
      if (!entry.id.endsWith("--lifecycle")) await expect(surface.getByRole("img").first().locator("svg, canvas").first()).toBeVisible();
      if (entry.id.endsWith("--loading")) await expect(surface.getByRole("status")).toHaveText("Loading chart");
      await audit(page);
      await page.screenshot({ path: info.outputPath(`${entry.id}.png`), fullPage: true });
      return;
    }
    if (entry.id === "charts-simplecharts--loading") {
      await expect(surface.getByRole("status", { name: "Loading chart" })).toBeVisible();
      await audit(page);
      return;
    }
    if (entry.id === "widgets-datagridwidget--loading") {
      await expect(surface.locator(".animate-pulse")).toBeVisible();
      await expect(surface.getByRole("alert")).toHaveCount(0);
      await audit(page);
      await page.screenshot({ path: info.outputPath("loading.png") });
      return;
    }
    if (entry.id === "widgets-datagridwidget--error") {
      await expect(surface.getByRole("alert")).toHaveText("Table data could not be loaded.");
      expect(expectedFailures.get(page)).toBe(1);
      await audit(page);
      await page.screenshot({ path: info.outputPath("error.png") });
      return;
    }
    if (entry.id.startsWith("monitoring-heartbeatindicator")) await expect(surface.locator("svg[aria-label]")).toBeVisible();
    else await expect(surface).not.toHaveText("");
    if (entry.id.startsWith("widgets-")) {
      await expect(surface.locator("section")).toBeVisible();
      await expect(surface.getByRole("alert")).toHaveCount(0);
      await expect(surface.getByText(/^No compatible|^No projected|^No regression|^No SHAP|^No feature/)).toHaveCount(0);
    }
    if (entry.id === "widgets-datagridwidget--empty") await expect(surface.getByText("No matching rows.", { exact: true })).toBeVisible();
    await audit(page);
    await page.screenshot({ path: info.outputPath(`${entry.id}.png`), fullPage: true });
  });
}

for (const [variant, height] of [["page", 28], ["compact", 20], ["comfortable", 36]] as const) {
  test(`DataGrid virtual ${variant} preserves scrolling and server controls`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, `widgets-datagridwidget--virtual-${variant}`, info.project.name);
    const surface = page.locator("[data-story-surface]");
    const area = surface.getByRole("region", { name: /scroll area/ });
    const rows = area.locator("tbody tr[data-index]");
    await expect(rows.first()).toHaveAttribute("data-index", "0");
    expect(await rows.count()).toBeLessThan(60);
    expect(Math.abs((await rows.first().boundingBox())!.height - height)).toBeLessThan(2);
    await expect(rows.nth(1)).toHaveClass(variant === "comfortable" ? /^(?!.*bg-muted\/25)/ : /bg-muted\/25/);
    expect(await area.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
    await area.focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => area.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
    await area.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(area.getByRole("cell", { name: "sample-500", exact: true })).toBeVisible();
    expect(await rows.count()).toBeLessThan(60);
    expect(Math.abs((await area.locator("thead").boundingBox())!.y - (await area.boundingBox())!.y)).toBeLessThan(2);
    await surface.getByRole("button", { name: "Next page", exact: true }).click();
    await expect(area.getByRole("cell", { name: "sample-501", exact: true })).toBeVisible();
    await expect(rows.first()).toHaveAttribute("data-index", "0");
    await surface.getByRole("button", { name: /^Filters/ }).click();
    await surface.getByLabel("Filter sample").fill("sample-500");
    await expect(surface.getByText("Page 1", { exact: true })).toBeVisible();
    await expect(area.locator("tbody")).not.toHaveAttribute("data-virtualized");
    await expect(area.getByRole("cell", { name: "sample-500", exact: true })).toBeVisible();
    await surface.getByLabel("Filter sample").fill("");
    await expect(rows.first()).toHaveAttribute("data-index", "0");
    await surface.getByRole("button", { name: "Columns", exact: true }).click();
    await page.getByRole("menuitemcheckbox", { name: "sample", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(surface.getByRole("button", { name: "Columns", exact: true })).toBeFocused();
    await expect(surface.getByLabel("Filter sample")).toBeVisible();
    await expect(rows.first().getByRole("cell")).toHaveCount(2);
    await area.getByRole("button", { name: "score", exact: true }).click();
    await expect(area.getByRole("columnheader", { name: /^score/ })).toHaveAttribute("aria-sort", "ascending");
    await expect(surface.locator("section")).toHaveAttribute("aria-busy", "false");
    await expect(rows.first()).toHaveAttribute("data-index", "0");
    await audit(page);
    await page.screenshot({ path: info.outputPath("grid-virtual-mobile.png"), fullPage: true });
  });
}

test("DataGrid toolbar searches server data, clears hidden filters and resets view", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "widgets-datagridwidget--default", info.project.name);
  const surface = page.locator("[data-story-surface]");
  await surface.getByRole("combobox", { name: "Search column" }).click();
  await page.getByRole("option", { name: "label", exact: true }).click();
  await surface.getByRole("searchbox", { name: "Search selected column" }).fill("cat");
  await expect(surface.getByText("12 rows", { exact: true })).toBeVisible();
  await expect(surface.getByRole("button", { name: "Filters 1", exact: true })).toBeVisible();
  await surface.getByRole("button", { name: "Columns", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: "label", exact: true }).click();
  await page.keyboard.press("Escape");
  await surface.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(surface.getByText("24 rows", { exact: true })).toBeVisible();
  await expect(surface.getByRole("searchbox")).toHaveValue("");
  await surface.getByRole("button", { name: "score", exact: true }).click();
  await expect(surface.locator("section")).toHaveAttribute("aria-busy", "false");
  await surface.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(surface.getByText("Page 2", { exact: true })).toBeVisible();
  const density = surface.getByRole("combobox", { name: "Density", exact: true });
  await density.focus();
  await page.keyboard.press("Enter");
  const results = await new AxeBuilder({page}).include('[role="listbox"]').analyze();
  expect(results.violations).toEqual([]);
  await page.getByRole("option", { name: "Compact", exact: true }).click();
  await expect(density).toBeFocused();
  await expect(surface.locator("tbody td").first()).toHaveClass(/py-0\.5/);
  await surface.getByRole("button", { name: "Reset view", exact: true }).click();
  await expect(surface.getByText("Page 1", { exact: true })).toBeVisible();
  await expect(surface.getByRole("columnheader")).toHaveCount(3);
  await expect(surface.locator("th[aria-sort]")).toHaveCount(0);
  await expect(density).toHaveText("Normal");
  await expect(surface.getByRole("button", { name: "Clear filters", exact: true })).toBeDisabled();
  await audit(page);
  await page.screenshot({path: info.outputPath("toolbar-mobile.png"),fullPage:true});
});

test("DataGrid filters, paginates and updates sort", async ({ page }, info) => {
  const queries: URLSearchParams[] = [];
  page.on("request", request => { const url = new URL(request.url()); if (url.pathname.endsWith("/tables")) queries.push(url.searchParams); });
  await open(page, "widgets-datagridwidget--default", info.project.name);
  await expect(page.getByText("24 rows", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(page.getByText("Page 2", { exact: true })).toBeVisible();
  await expect.poll(() => queries.at(-1)?.get("offset")).toBe("10");
  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByLabel("Filter label").fill("cat");
  await expect(page.getByText("12 rows", { exact: true })).toBeVisible();
  await expect(page.getByText("Page 1", { exact: true })).toBeVisible();
  expect(queries.at(-1)?.getAll("filter")).toEqual(["label=cat"]);
  expect(queries.at(-1)?.get("offset")).toBe("0");
  await page.getByRole("button", { name: "score", exact: true }).click();
  await expect(page.getByRole("columnheader", { name: /^score/ })).toHaveAttribute("aria-sort", "ascending");
  await expect.poll(() => queries.at(-1)?.get("sort")).toBe("score");
  await expect(page.locator("[data-story-surface] section")).toHaveAttribute("aria-busy", "false");
  await page.getByRole("button", { name: "score", exact: true }).click();
  await expect.poll(() => queries.at(-1)?.get("order")).toBe("desc");
});

test("DataGrid keeps its last visible column and restores hidden columns", async ({ page }, info) => {
  await open(page, "widgets-datagridwidget--selected-columns", info.project.name);
  const surface = page.locator("[data-story-surface]");
  await expect(surface.getByRole("columnheader")).toHaveCount(1);
  await surface.getByRole("button", { name: "Columns", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: "score", exact: true }).click();
  await expect(page.getByRole("menuitemcheckbox", { name: "score", exact: true })).toBeChecked();
  await page.getByRole("menuitemcheckbox", { name: "label", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(surface.getByRole("columnheader")).toHaveCount(2);
  await audit(page);
});

test("Large fixture uses real server pagination and missing values remain visible", async ({ page }, info) => {
  await open(page, "widgets-datagridwidget--large-dataset", info.project.name);
  await expect(page.getByText("5,000 rows", { exact: true })).toBeVisible();
  await expect(page.locator("[data-story-surface] tbody tr")).toHaveCount(50);
  await expect(page.getByText("sample-1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(page.getByText("sample-51", { exact: true })).toBeVisible();
  await open(page, "widgets-datagridwidget--missing-values", info.project.name);
  await expect(page.getByRole("cell", { name: "—", exact: true }).first()).toBeVisible();
});

for (const [id, trigger] of [["ui-dialog--default", "Configure widget"], ["ui-sheet--default", "Node details"]]) {
  test(`${id} opens and closes`, async ({ page }, info) => {
    await open(page, id, info.project.name);
    await page.getByRole("button", { name: trigger, exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await audit(page);
    const dialog = page.getByRole("dialog");
    for (let index = 0; index < 8; index++) {
      await page.keyboard.press(index < 4 ? "Tab" : "Shift+Tab");
      await expect(dialog.locator(":focus")).toHaveCount(1);
    }
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("button", { name: trigger, exact: true })).toBeFocused();
  });
}

test("SHAP switches visualization through Storybook args", async ({ page }, info) => {
  await open(page, "widgets-shapsummarywidget--default", info.project.name);
  await page.getByRole("button", { name: "Beeswarm", exact: true }).click();
  await expect(page.getByRole("button", { name: "Global bar", exact: true })).toBeVisible();
});


test("Columns menu supports keyboard selection and focus restoration", async ({ page }, info) => {
  await open(page, "widgets-datagridwidget--default", info.project.name);
  const trigger = page.getByRole("button", { name: "Columns", exact: true });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const item = page.getByRole("menuitemcheckbox").first();
  await expect(item).toBeFocused();
  await expect(item).toBeChecked();
  await audit(page);
  await page.keyboard.press("Space");
  await expect(item).not.toBeChecked();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("Tooltip is available from keyboard focus", async ({ page }, info) => {
  await open(page, "ui-tooltip--default", info.project.name);
  await page.keyboard.press("Tab");
  const trigger = page.getByRole("button", { name: "CPU allocation", exact: true });
  await expect(trigger).toBeFocused();
  await expect(page.getByRole("tooltip")).toHaveText("Reserved CPU cores for this job");
  await audit(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("Job actions menu is accessible when open", async ({ page }, info) => {
  await open(page, "tables-jobtable--default", info.project.name);
  const trigger = page.getByRole("button", { name: /^Actions for/ }).first();
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Open details", exact: true })).toBeFocused();
  await audit(page);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

for (const type of ["histogram", "boxplot", "violin"] as const) {
  test(`Distribution ${type} uses engine tooltips, legends and responsive axes`, async ({ page }, info) => {
    await open(page, `widgets-distributionwidget--grouped-${type}`, info.project.name);
    const chart = page.getByRole("img", { name: `${type} distribution with 2 series` });
    await expect(chart.locator("svg")).toBeVisible();
    if (type === "boxplot") {
      const bounds = await chart.locator("svg path").evaluateAll(elements => elements.map(el => { const box = el.getBoundingClientRect(); return { width: box.width, height: box.height, center: box.y + box.height / 2 }; }));
      // The configured box width is 28px; exclude the legend's 26px background.
      const boxes = bounds.filter(box => box.width > 40 && Math.abs(box.height - 28) < 1);
      const outliers = bounds.filter(box => box.width >= 4 && box.width <= 8 && box.height >= 4 && box.height <= 8);
      expect(boxes).toHaveLength(2);
      for (const box of boxes) expect(outliers.some(point => Math.abs(point.center - box.center) < 2)).toBe(true);
    }
    const shapes = chart.locator('svg path[fill]:not([fill="none"])');
    // The legend's transparent background can be larger than the box, depending on fonts.
    const index = await shapes.evaluateAll(elements => elements.map((el, index) => { const box = el.getBoundingClientRect(); return { index, area: el.getAttribute("fill-opacity") === "0" ? 0 : box.width * box.height }; }).sort((a, b) => b.area - a.area)[0].index);
    await shapes.nth(index).hover({ force: true });
    const tooltip = chart.locator(".distribution-tooltip");
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText("Latency with outlier");
    await expect(tooltip).toContainText("ms");
    await expect(tooltip).toContainText(type === "histogram" ? "Count:" : "Median:");
    await expect(page.getByText(/psi/)).toBeVisible();
    await page.screenshot({ path: info.outputPath("distribution-tooltip.png"), fullPage: true });
    const visibleShapes = await shapes.count();
    await chart.locator("svg text").filter({ hasText: "Latency with outlier · Training" }).click();
    await expect.poll(() => shapes.count()).toBeLessThan(visibleShapes);
    await chart.locator("svg text").filter({ hasText: "Latency with outlier · Training" }).click();
    await expect(shapes).toHaveCount(visibleShapes);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => (await chart.locator("svg").boundingBox())!.width).toBeLessThan(390);
    await audit(page);
    await page.screenshot({ path: info.outputPath("distribution-mobile.png"), fullPage: true });
  });
}

test("Importance bars show signed tooltips, full labels and resize with scroll", async ({ page }, info) => {
  await open(page, "widgets-featureimportancewidget--magnitude-with-long-labels", info.project.name);
  const chart = page.getByRole("img", { name: "Feature importance bars" });
  await expect(chart.locator("svg")).toBeVisible();
  await chart.locator('svg path[fill]:not([fill="none"])').first().hover({ force: true });
  const tooltip = chart.locator(".importance-tooltip");
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText("feature_1_with_a_very_long_descriptive_name_for_readability");
  await expect(tooltip).toContainText("-1");
  await expect(tooltip).toContainText("Permutation");
  await page.screenshot({ path: info.outputPath("importance-tooltip.png"), fullPage: true });
  await page.getByLabel("Feature count").selectOption("50");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await chart.locator("svg").boundingBox())!.width).toBeLessThan(390);
  const area = page.getByRole("region", { name: "Feature importance values" });
  await area.focus();
  await page.keyboard.press("PageDown");
  await expect.poll(() => area.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await audit(page);
  await page.screenshot({ path: info.outputPath("importance-mobile.png"), fullPage: true });
});

test("Chart adapters preserve importance controls and regression resize", async ({ page }, info) => {
  const queries: URLSearchParams[] = [];
  page.on("request", request => { const url = new URL(request.url()); if (url.pathname.endsWith("/tables")) queries.push(url.searchParams); });
  await open(page, "widgets-featureimportancewidget--signed-with-long-labels", info.project.name);
  await page.getByLabel("Feature count").selectOption("10");
  await expect.poll(() => queries.at(-1)?.get("limit")).toBe("10");
  await page.getByRole("button", { name: "Next importance page" }).click();
  await expect.poll(() => queries.at(-1)?.get("offset")).toBe("10");
  await page.getByRole("button", { name: "Signed", exact: true }).click();
  await expect.poll(() => queries.at(-1)?.get("absolute")).toBe("true");
  expect(queries.at(-1)?.get("offset")).toBe("0");
  await expect(page.getByRole("button", { name: "Magnitude", exact: true })).toBeVisible();
  await open(page, "widgets-regressiondiagnosticswidget--default", info.project.name);
  const chart = page.getByRole("img", { name: /^Prediction versus actual scatter/ });
  const svg = chart.locator("svg");
  await expect(svg).toBeVisible();
  const dimensions = (await svg.boundingBox())!;
  expect(dimensions.width).toBeCloseTo(dimensions.height, 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await svg.boundingBox())!.width).toBeLessThan(dimensions.width);
  await expect(page.getByRole("list", { name: "Regression observations" })).toContainText(/x .*y /);
  await audit(page);
  await page.screenshot({ path: info.outputPath("chart-mobile.png"), fullPage: true });
});

test("Scrollable feature values and chart markers are keyboard reachable", async ({ page }, info) => {
  await open(page, "widgets-featureimportancewidget--signed-with-long-labels", info.project.name);
  await page.getByRole("button", { name: "Signed", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("region", { name: "Feature importance values" })).toBeFocused();
  await open(page, "charts-timeserieschart--anomaly-points", info.project.name);
  await page.getByRole("button", { name: /^Reset zoom/ }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Checkpoint Anomaly at step 30", exact: true })).toBeFocused();
  await expect(page.getByText("Checkpoint · Anomaly at step 30", { exact: true })).toBeVisible();
  await audit(page);
});

test("Progress exposes its numeric value to assistive technology", async ({ page }, info) => {
  await open(page, "widgets-progresswidget--complete", info.project.name);
  await expect(page.getByRole("progressbar", { name: "Global progress" })).toHaveAttribute("aria-valuenow", "100");
});


for (const preference of ["reduce", "no-preference"] as const) {
  test(`Motion presets enter, remain interactive and exit (${preference})`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: preference });
    for (const variant of ["fade", "slide", "scale", "enter-exit", "panel"]) {
      await open(page, `foundations-motion--${variant}`, info.project.name);
      const toggle = page.getByRole("button", { name: "Toggle example", exact: true });
      await toggle.click();
      const example = page.getByRole("region", { name: "Animation example" });
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await expect(example).toBeVisible();
      await expect(example).toHaveCSS("opacity", "1");
      if (preference === "reduce") await expect(example).toHaveCSS("transform", "none");
      await page.getByRole("button", { name: "Count: 0", exact: true }).click();
      await expect(page.getByRole("button", { name: "Count: 1", exact: true })).toBeVisible();
      await audit(page);
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(page.getByRole("region", { name: "Animation example" })).toHaveCount(0);
      await expect(page.locator('[aria-label="Animation example"]')).toHaveCount(0);
      await expect(toggle).toBeFocused();
    }
  });

  test(`Motion layout reorders while preserving content (${preference})`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: preference });
    await open(page, "foundations-motion--layout", info.project.name);
    await page.getByRole("button", { name: "Reverse order" }).click();
    await expect(page.getByRole("listitem")).toHaveText(["Gamma", "Beta", "Alpha"]);
    if (preference === "reduce") await expect(page.getByRole("listitem").first()).toHaveCSS("transform", "none");
    await audit(page);
  });
}

test("Motion responds to preference changes without reloading", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, "foundations-motion--slide", info.project.name);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Toggle example" }).click();
  const example = page.getByRole("region", { name: "Animation example" });
  await expect(example).toHaveCSS("transform", "none");
  await expect(example).toHaveCSS("opacity", "1");
  await page.getByRole("button", { name: "Toggle example" }).click();
  await expect(page.locator('[aria-label="Animation example"]')).toHaveCount(0);
});

test("Projection canvas supports 20,000 points, zoom, pan and keyboard inspection", async ({ page }, info) => {
  const queries: URLSearchParams[] = [];
  page.on("request", request => { const url = new URL(request.url()); if (url.pathname.endsWith("/tables")) queries.push(url.searchParams); });
  await open(page, "widgets-projectionscatterwidget--large-dataset", info.project.name);
  const chart = page.getByRole("img", { name: "Embedding scatter with 20000 points" });
  const canvas = chart.locator("canvas").first();
  await expect(canvas).toBeVisible();
  await expect(page.getByText(/20000\/21000 points \(sampled\)/)).toBeVisible();
  expect(queries).toHaveLength(40); expect(queries.every(q => q.get("limit") === "500" && q.get("sample") === "true")).toBe(true);
  expect(await chart.locator("*").count()).toBeLessThan(30);
  await expect(chart.locator("svg, circle")).toHaveCount(0);
  const pixels = () => canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  await expect.poll(async () => (await pixels()).length).toBeGreaterThan(10000);
  const before = await pixels();
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect.poll(pixels).not.toBe(before);
  const zoomed = await pixels();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 35, box.y + box.height / 2 + 20, { steps: 8 }); await page.mouse.up();
  await expect.poll(pixels).not.toBe(zoomed);
  await page.getByRole("button", { name: "Reset view", exact: true }).click();
  await page.getByRole("spinbutton", { name: "Inspect point" }).fill("20000");
  await expect(page.locator("output")).toContainText("sample-19999");
  await page.getByRole("button", { name: "Color: label" }).click();
  await expect(page.getByRole("button", { name: "Color: cluster" })).toBeVisible();
  expect(queries).toHaveLength(40);
  await page.screenshot({ path: info.outputPath("projection-large.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBeLessThan(390);
  const resized = (await canvas.boundingBox())!; expect(resized.width).toBeCloseTo(resized.height, 0);
  await audit(page);
  await page.screenshot({ path: info.outputPath("projection-mobile.png"), fullPage: true });
});

test("Projection canvas exposes sample tooltips and click selection", async ({ page }, info) => {
  await open(page, "widgets-projectionscatterwidget--single-point", info.project.name);
  const chart = page.getByRole("img", { name: "Embedding scatter with 1 points" });
  const canvas = chart.locator("canvas").first(); await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  await canvas.hover({ position: { x: 64 + (box.width - 80) / 2, y: 16 + (box.height - 80) / 2 } });
  await expect(chart.locator(".projection-tooltip")).toContainText("sample-0");
  await expect(chart.locator(".projection-tooltip")).toContainText("Cluster: A");
  await page.mouse.click(box.x + 64 + (box.width - 80) / 2, box.y + 16 + (box.height - 80) / 2);
  await expect(page.locator("output")).toContainText("sample-0");
  await page.screenshot({ path: info.outputPath("projection-tooltip.png"), fullPage: true });
});

for (const variant of ["default", "reverse-with-units"] as const) {
  test(`Regression ${variant} preserves reference, tooltip, legend and responsive axes`, async ({ page }, info) => {
    await open(page, `widgets-regressiondiagnosticswidget--${variant}`, info.project.name);
    const chart = page.getByRole("img", { name: /^(Residual|Prediction versus actual) scatter/ });
    const svg = chart.locator("svg"); await expect(svg).toBeVisible(); if (variant === "default") { const box = (await svg.boundingBox())!; expect(box.width).toBeCloseTo(box.height, 0); }
    const reference = svg.locator('path[stroke-dasharray]'); await expect(reference).toHaveCount(1);
    const symbols = svg.locator('path[transform][fill]:not([fill="none"])');
    const initial = await symbols.count(); expect(initial).toBeGreaterThan(1);
    await symbols.nth(5).hover({ force: true });
    await expect(chart.locator(".regression-tooltip")).toBeVisible();
    await expect(chart.locator(".regression-tooltip")).toContainText(/x .*y /);
    if (variant === "reverse-with-units") { await expect(chart.locator(".regression-tooltip")).toContainText("ms"); await expect(page.getByText(/RMSE/)).toBeVisible(); }
    await page.screenshot({ path: info.outputPath("regression-tooltip.png"), fullPage: true });
    const legend = svg.locator("text").filter({ hasText: "Training" }).last();
    await legend.click(); await expect.poll(() => symbols.count()).toBeLessThan(initial);
    await expect(reference).toHaveCount(1);
    await legend.click(); await expect(symbols).toHaveCount(initial);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => (await svg.boundingBox())!.width).toBeLessThan(390);
    await audit(page); await page.screenshot({ path: info.outputPath("regression-mobile.png"), fullPage: true });
  });
}

 test("RGL prototype supports editing, constraints, collision modes and restore", async ({ page }, info) => {
  await open(page, "evaluation-gridlayoutprototype--eight-widgets", info.project.name);
  const tile = page.locator('[data-prototype-widget="widget-1"]');
  await expect(page.locator("[data-prototype-widget]")).toHaveCount(8);
  const state = async () => JSON.parse(await page.locator("[data-layout-state]").textContent() ?? "{}");
  const drag = async (dx: number, dy: number, resize = false) => {
    await tile.evaluate(async el => { await Promise.all(el.getAnimations().map(animation => animation.finished)); });
    const target = resize ? tile.locator(".react-resizable-handle") : tile.locator(".prototype-handle");
    await target.scrollIntoViewIfNeeded();
    const box = (await target.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, {steps:12}); await page.mouse.up();
    await tile.evaluate(async el => { await Promise.all(el.getAnimations().map(animation => animation.finished)); });
  };
  const initial = await state();
  await drag(0,80); expect(await state()).toEqual(initial);
  await expect(tile.locator(".react-resizable-handle")).not.toBeVisible();
  await page.getByLabel("Edit mode", {exact:true}).check();
  const column = ((await page.locator("[data-grid-prototype]").boundingBox())!.width + 8) / 12;
  await drag(column*3,0); expect((await state()).desktop).toEqual(initial.desktop);
  await drag(0,80);
  await expect.poll(async () => (await state()).desktop.find((v: {i:string})=>v.i==="widget-1").y).toBe(2);
  await page.getByRole("button",{name:"Serialize",exact:true}).click();
  const saved = JSON.parse(await page.getByLabel("Layout snapshot").inputValue());
  await page.getByRole("button",{name:"Reset",exact:true}).click();
  await page.getByRole("button",{name:"Restore",exact:true}).click();
  await expect(page.getByRole("status")).toHaveText("Restored");
  expect((await state()).desktop.map(({i,x,y,w,h}: {i:string;x:number;y:number;w:number;h:number})=>({i,x,y,w,h}))).toEqual(saved.layouts.desktop.map(({i,x,y,w,h}: {i:string;x:number;y:number;w:number;h:number})=>({i,x,y,w,h})));
  await page.getByRole("button",{name:"Reset",exact:true}).click();
  await page.getByLabel("Vertical compaction").check();
  await expect.poll(async () => (await state()).desktop.find((v:{i:string})=>v.i==="widget-5").y).toBe(3);
  await page.getByRole("button",{name:"Reset",exact:true}).click();
  await page.getByLabel("Block collisions").uncheck();
  await drag(column*3,0);
  await expect.poll(async () => (await state()).desktop.find((v:{i:string})=>v.i==="widget-2").y).toBeGreaterThan(0);
  await page.getByRole("button",{name:"Reset",exact:true}).click();
  await page.getByLabel("Block collisions").uncheck();
  await drag(column*8,320,true);
  const enlarged=(await state()).desktop.find((v:{i:string})=>v.i==="widget-1"); expect(enlarged.w).toBe(6); expect(enlarged.h).toBe(6);
  await drag(-column*4.5,-180,true);
  const shrunk=(await state()).desktop.find((v:{i:string})=>v.i==="widget-1"); expect(shrunk.w).toBe(2); expect(shrunk.h).toBe(2);
  await page.getByLabel("Edit mode",{exact:true}).uncheck();
  const items=(await state()).desktop;
  for (const a of items) for (const b of items) if(a.i!==b.i) expect(a.x+a.w<=b.x || b.x+b.w<=a.x || a.y+a.h<=b.y || b.y+b.h<=a.y).toBe(true);
  const locked=await state(); await drag(80,80); expect(await state()).toEqual(locked);
  await audit(page); await page.screenshot({path:info.outputPath("rgl-edited.png"),fullPage:true});
});

test("RGL prototype preserves desktop on resize and rejects invalid snapshots", async ({ page }, info) => {
  await open(page, "evaluation-gridlayoutprototype--eight-widgets", info.project.name);
  await page.getByRole("button",{name:"Serialize",exact:true}).click();
  const snapshot=JSON.parse(await page.getByLabel("Layout snapshot").inputValue());
  await page.setViewportSize({width:390,height:844});
  await expect(page.getByText("mobile · 6 columns",{exact:true})).toBeVisible();
  const grid=(await page.locator("[data-grid-prototype]").boundingBox())!;
  for(const tile of await page.locator("[data-prototype-widget]").all()) { await expect.poll(async()=>{const box=(await tile.boundingBox())!; return box.x >= grid.x-1 && box.x+box.width <= grid.x+grid.width+1;}).toBe(true); }
  await audit(page); await page.screenshot({path:info.outputPath("rgl-mobile.png"),fullPage:true});
  await page.setViewportSize({width:1280,height:720});
  await expect(page.getByText("desktop · 12 columns",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Serialize",exact:true}).click();
  expect(JSON.parse(await page.getByLabel("Layout snapshot").inputValue()).layouts.desktop).toEqual(snapshot.layouts.desktop);
  snapshot.layouts.desktop[0].w=99;
  await page.getByLabel("Layout snapshot").fill(JSON.stringify(snapshot));
  await page.getByRole("button",{name:"Restore",exact:true}).click();
  await expect(page.getByRole("status")).toContainText("Invalid snapshot");
  const current=JSON.parse(await page.locator("[data-layout-state]").textContent()??"{}"); expect(current.desktop[0].w).toBe(3);
});
