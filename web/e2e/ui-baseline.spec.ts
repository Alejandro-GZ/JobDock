import { expect, test, type Page } from "@playwright/test";
import { installFixtures } from "./ui-fixtures";

const observations = new WeakMap<Page, { errors: string[]; unexpected: string[] }>();
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  const unexpected = await installFixtures(page);
  observations.set(page, { errors, unexpected });
});
test.afterEach(async ({ page }) => {
  const { errors, unexpected } = observations.get(page)!;
  expect(unexpected, "All API requests are explicitly mocked").toEqual([]);
  expect(errors, "No runtime or console errors").toEqual([]);
});

for (const [path, role, name] of [
  ["/jobs", "link", "Training"], ["/jobs/job-1", "heading", "Training"], ["/jobs/new", "heading", "New job"],
  ["/builds", "link", "Training image"], ["/builds/build-1", "heading", "Training image"], ["/nodes", "button", "Enroll node"],
  ["/nodes/node-1", "heading", "CPU worker"], ["/secrets", "heading", "No secrets yet"], ["/tokens", "button", "New token"],
  ["/users", "cell", "admin"], ["/audit", "heading", "No audit activity yet"],
] as const) {
  test(`view ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole(role, { name, exact: true }).first()).toBeVisible();
    await expect(page).toHaveScreenshot(`${path.replaceAll("/", "-").slice(1)}.png`, { fullPage: true });
  });
}

test("Overview panels", async ({ page }) => {
  await page.goto("/");
  const pool = page.getByRole("button", { name: "Toggle pool usage" });
  await expect(pool).toBeVisible();
  await expect(page.locator(".react-flow__node").filter({ hasText: "CPU worker" })).toBeVisible();
  await expect(page.locator(".react-flow__node").filter({ hasText: "Dock" })).toBeInViewport();
  await expect(page.getByText("CPU worker", { exact: true })).toBeInViewport();
  await expect(page.locator(".react-flow__viewport")).toHaveCSS("visibility", "visible");
  // Keep the graph stationary without fast-forwarding React Flow transitions.
  await page.addStyleTag({ content: ".react-flow *, .react-flow *::before, .react-flow *::after { animation: none !important; transition: none !important; }" });
  expect(await page.screenshot({ animations: "allow" })).toMatchSnapshot("overview-topology.png", { threshold: 0.1, maxDiffPixels: 100 });
  await pool.click();
  await expect(pool).toHaveAttribute("aria-expanded", "true");
  await pool.click();
  await expect(pool).toHaveAttribute("aria-expanded", "false");
  const jobs = page.getByRole("button", { name: "Toggle active and recent jobs" });
  await jobs.click();
  await expect(jobs).toHaveAttribute("aria-expanded", "true");
  await jobs.click();
  await expect(jobs).toHaveAttribute("aria-expanded", "false");
});

test("Job navigation, dialogs and dashboard", async ({ page }) => {
  await page.goto("/jobs");
  await page.getByRole("link", { name: "Training", exact: true }).click();
  await expect(page).toHaveURL(/\/jobs\/job-1$/);
  await page.getByRole("button", { name: "Open attempt history" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("tab", { name: "Metrics", exact: true }).click();
  await expect(page.getByText("cat", { exact: true })).toBeVisible();
  await expect(page).toHaveScreenshot("data-grid.png", { fullPage: true });
  await page.getByRole("button", { name: "Edit dashboard", exact: true }).click();
  await expect(page.getByRole("button", { name: "Done", exact: true })).toBeVisible();
  await expect(page).toHaveScreenshot("dashboard-editor.png", { fullPage: true });
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Templates", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Search templates" })).toBeVisible();
  await expect(page).toHaveScreenshot("dashboard-templates.png", { fullPage: true });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("New Job retains fields between steps", async ({ page }) => {
  await page.goto("/jobs/new");
  await page.getByPlaceholder("nightly-training").fill("Baseline job");
  await page.getByPlaceholder("registry.example.com/team/image:tag").fill("python:3.13");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByLabel("CPU cores value")).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByPlaceholder("nightly-training")).toHaveValue("Baseline job");
  await expect(page.getByPlaceholder("registry.example.com/team/image:tag")).toHaveValue("python:3.13");
});
