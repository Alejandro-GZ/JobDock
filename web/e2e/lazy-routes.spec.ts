import { expect, test } from "@playwright/test";
import { readdirSync } from "node:fs";
import { installFixtures } from "./ui-fixtures";

const views = ["jobs", "job-detail", "new-job", "builds", "build-detail", "new-build", "nodes", "node-detail", "secrets", "tokens", "users", "audit"];
const assets = readdirSync(new URL("../dist/assets/", import.meta.url));
const chunks = views.map(view => {
  const file = assets.find(file => new RegExp(`^${view}-[^.]+\\.js$`).test(file));
  if (!file) throw new Error(`Missing production route chunk: ${view}`);
  return `/assets/${file}`;
});

function componentChunk(name: string) {
  const file = assets.find(file => new RegExp(`^${name}-[^.]+\\.js$`).test(file));
  if (!file) throw new Error(`Missing deferred component chunk: ${name}`);
  return `/assets/${file}`;
}

test.beforeEach(async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: info.project.name as "light" | "dark", reducedMotion: "reduce" });
});

test("Overview defers route chunks and navigation keeps the shell while loading", { tag: "@dark" }, async ({ page }, info) => {
  const unexpected = await installFixtures(page), errors: string[] = [], requested = new Set<string>();
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => requested.add(new URL(request.url()).pathname));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Toggle pool usage" })).toBeVisible();
  await expect(page.locator("html")).toHaveClass(new RegExp(info.project.name));
  expect(chunks.filter(chunk => requested.has(chunk))).toEqual([]);

  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(`**${chunks[0]}`, async route => { await gate; await route.continue(); });
  try {
    await page.getByRole("link", { name: "Jobs", exact: true }).click();
    const loading = page.getByRole("status", { name: "Loading page", exact: true });
    await expect(loading).toBeVisible();
    await expect(page.getByRole("navigation")).toBeVisible();
    await expect(page.getByRole("link", { name: "Overview", exact: true })).toBeVisible();
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
    await expect(loading.locator(".animate-pulse").first()).toHaveCSS("animation-name", "none");
  } finally { release(); }
  await expect(page.getByRole("link", { name: "Training", exact: true })).toBeVisible();
  await expect(page.getByRole("status", { name: "Loading page", exact: true })).toHaveCount(0);
  expect(requested.has(chunks[0])).toBe(true);
  expect(chunks.slice(1).filter(chunk => requested.has(chunk))).toEqual([]);
  await page.goBack();
  await expect(page.getByRole("button", { name: "Toggle pool usage" })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("link", { name: "Training", exact: true })).toBeVisible();
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
});

test("A direct lazy route loads on refresh", async ({ page }) => {
  const unexpected = await installFixtures(page), errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/jobs/job-1");
  await expect(page.getByRole("heading", { name: "Training", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Training", exact: true })).toBeVisible();
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
});

test("Job Detail loads metrics and templates only when requested", async ({ page }) => {
  const unexpected = await installFixtures(page), errors: string[] = [], requested = new Set<string>();
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => requested.add(new URL(request.url()).pathname));
  const metrics = componentChunk("metrics-panel"), templates = componentChunk("dashboard-template-picker");
  const widgets = ["evaluation-curve-widget", "feature-importance-widget", "distribution-widget", "shap-summary-widget", "projection-scatter-widget", "regression-diagnostics-widget", "live-logs", "observation-plot"].map(componentChunk);
  await page.goto("/jobs/job-1");
  await expect(page.getByRole("heading", { name: "Allocated resources" })).toBeVisible();
  expect([metrics, templates, ...widgets].filter(chunk => requested.has(chunk))).toEqual([]);

  let releaseMetrics!: () => void;
  const metricsGate = new Promise<void>(resolve => { releaseMetrics = resolve; });
  await page.route(`**${metrics}`, async route => { await metricsGate; await route.continue(); });
  try {
    await page.getByRole("tab", { name: "Metrics", exact: true }).click();
    await expect(page.getByRole("status", { name: "Loading page", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Training", exact: true })).toBeVisible();
    await page.getByRole("tab", { name: "Overview", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Allocated resources" })).toBeVisible();
    await page.getByRole("tab", { name: "Metrics", exact: true }).click();
  } finally { releaseMetrics(); }
  await expect(page.getByRole("cell", { name: "cat", exact: true })).toBeVisible();
  expect([templates, ...widgets].filter(chunk => requested.has(chunk))).toEqual([]);

  let releaseTemplates!: () => void;
  const templateGate = new Promise<void>(resolve => { releaseTemplates = resolve; });
  await page.route(`**${templates}`, async route => { await templateGate; await route.continue(); });
  try {
    await page.getByRole("button", { name: "Templates", exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText("Loading available templates");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  } finally { releaseTemplates(); }
  await page.getByRole("button", { name: "Templates", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByText("Loading available templates…", { exact: true })).toHaveCount(0);
  expect(requested.has(templates)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("cell", { name: "cat", exact: true })).toBeVisible();
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
});
