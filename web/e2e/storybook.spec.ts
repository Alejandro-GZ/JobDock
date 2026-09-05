import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

// Discover every built story so new variants automatically join the smoke suite.
const index = JSON.parse(readFileSync(new URL("../storybook-static/index.json", import.meta.url), "utf8")) as { entries: Record<string, { id: string; type: string }> };
const failures = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  failures.set(page, errors);
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  page.on("response", response => {
    if (new URL(response.url()).pathname.startsWith("/api/") && !response.fromServiceWorker()) errors.push(`API escaped MSW: ${response.url()}`);
  });
});
test.afterEach(async ({ page }) => { expect(failures.get(page)).toEqual([]); });

async function open(page: Page, id: string, theme: string) {
  await page.goto(`/iframe.html?id=${id}&viewMode=story&globals=theme:${theme}`);
  await expect(page.locator("[data-story-surface]")).toBeVisible();
  await expect(page.locator("html")).toHaveClass(new RegExp(theme));
  await expect(page.locator("[data-story-surface] .animate-pulse")).toHaveCount(0);
}

for (const entry of Object.values(index.entries).filter(entry => entry.type === "story")) {
  test(entry.id, async ({ page }, info) => {
    await open(page, entry.id, info.project.name);
    const surface = page.locator("[data-story-surface]");
    if (entry.id.startsWith("monitoring-heartbeatindicator")) await expect(surface.locator("svg[aria-label]")).toBeVisible();
    else await expect(surface).not.toHaveText("");
    if (entry.id.startsWith("widgets-")) {
      await expect(surface.locator("section")).toBeVisible();
      await expect(surface.getByRole("alert")).toHaveCount(0);
      await expect(surface.getByText(/^No compatible|^No projected|^No regression|^No SHAP|^No feature/)).toHaveCount(0);
    }
    await page.screenshot({ path: info.outputPath(`${entry.id}.png`), fullPage: true });
  });
}

test("DataGrid filters, paginates and updates sort", async ({ page }, info) => {
  await open(page, "widgets-datagridwidget--default", info.project.name);
  await expect(page.getByText("24 rows", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(page.getByText("Page 2", { exact: true })).toBeVisible();
  await page.getByLabel("Filter label").fill("cat");
  await expect(page.getByText("12 rows", { exact: true })).toBeVisible();
  await expect(page.getByText("Page 1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "score", exact: true }).click();
  await expect(page.getByRole("button", { name: "score ↑", exact: true })).toBeVisible();
});

for (const [id, trigger] of [["ui-dialog--default", "Configure widget"], ["ui-sheet--default", "Node details"]]) {
  test(`${id} opens and closes`, async ({ page }, info) => {
    await open(page, id, info.project.name);
    await page.getByRole("button", { name: trigger, exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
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
