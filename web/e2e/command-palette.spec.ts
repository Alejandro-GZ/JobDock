import { expect, test } from "@playwright/test";
import { installFixtures } from "./ui-fixtures";

test("Command palette finds pages and jobs, and offers what the page can do", async ({ page }) => {
  const unexpected = await installFixtures(page), errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/jobs");
  await expect(page.getByRole("link", { name: "New job", exact: true })).toBeVisible();
  const palette = page.getByRole("dialog", { name: "Command palette" }), input = palette.getByRole("combobox");
  await page.keyboard.press("Control+k");
  await expect(input).toBeFocused();
  await input.fill("nodes");
  await expect(palette.getByRole("option").first()).toHaveText("Nodes");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/nodes$/);
  await expect(palette).toHaveCount(0);

  // Jobs are found by name and opened with the keyboard alone.
  await page.keyboard.press("Control+k");
  await input.fill("job-1");
  await expect(palette.getByRole("group", { name: "Jobs" }).getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/jobs\/job-1$/);
  await expect(page.getByRole("tab", { name: "Metrics", exact: true })).toBeEnabled();

  // The job page adds its own actions.
  await page.keyboard.press("Control+k");
  await expect(palette.getByRole("group", { name: "This job" })).toBeVisible();
  await input.fill("metrics dash");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tab", { name: "Metrics", exact: true })).toHaveAttribute("aria-selected", "true");

  await page.keyboard.press("Control+k");
  await input.fill("nothing like this");
  await expect(palette.getByText("Nothing matches")).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(palette).toHaveCount(0);
  expect(errors).toEqual([]);
  expect(unexpected).toEqual([]);
});

test("Navigation works from the keyboard and on a phone", async ({ page }) => {
  await installFixtures(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/jobs");
  const rail = page.locator("[data-rail]");
  expect((await rail.boundingBox())!.width).toBe(64);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(rail.getByRole("button", { name: "Search" })).toBeFocused();
  await expect.poll(async () => (await rail.boundingBox())!.width).toBe(224);
  await rail.getByRole("button", { name: /account menu/ }).press("Enter");
  await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  const menu = page.getByRole("dialog", { name: "Navigation" });
  await expect(menu.getByRole("button", { name: /account menu/ })).toBeVisible();
  await menu.getByRole("link", { name: "Nodes" }).click();
  await expect(page).toHaveURL(/\/nodes$/);
  await expect(menu).toHaveCount(0);
});

test("New Job scrolls with the wheel when it does not fit", async ({ page }) => {
  await installFixtures(page);
  await page.setViewportSize({ width: 1366, height: 500 });
  await page.goto("/jobs/new");
  const heading = page.getByRole("heading", { name: "New job" });
  await expect(heading).toBeInViewport();
  await page.mouse.move(600, 250);
  await page.mouse.wheel(0, 2000);
  await expect(heading).not.toBeInViewport();
});
