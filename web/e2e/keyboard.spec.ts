import { expect, test, type Locator, type Page } from "@playwright/test";
import { installFixtures, node, now } from "./ui-fixtures";

/** Presses Tab until the control has focus, so an unreachable one fails the test. */
async function tabTo(page: Page, target: Locator, limit = 60) {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < limit; presses++) {
    if (await target.evaluate(element => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Not reachable with Tab: ${target}`);
}

async function open(page: Page, path: string) {
  await installFixtures(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(path);
}

test("A job can be found, inspected and acted on without a mouse", async ({ page }) => {
  await open(page, "/jobs");
  const search = page.getByRole("textbox", { name: "Search jobs" });
  await tabTo(page, search);
  await page.keyboard.type("training");
  const actions = page.getByRole("button", { name: /^Actions for/ }).first();
  await page.keyboard.press("Control+a"); await page.keyboard.press("Delete");
  await tabTo(page, actions);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { disabled: false }).first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(actions).toBeFocused();

  await page.goto("/jobs/job-1");
  const execution = page.getByRole("tab").first();
  await tabTo(page, execution);
  const before = await page.getByRole("tab", { selected: true }).textContent();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { selected: true })).not.toHaveText(before!);
  await expect(page.getByRole("tab", { selected: true })).toBeFocused();
});

test("Nodes open from their name and their menu works from the keyboard", async ({ page }) => {
  await open(page, "/nodes");
  const menu = page.getByRole("button", { name: `Actions for ${node.name}` });
  await tabTo(page, menu);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Edit name and labels" })).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Edit node metadata" });
  await expect(dialog).toBeVisible();
  // Focus stays inside an open dialog.
  for (let presses = 0; presses < 12; presses++) { await page.keyboard.press("Tab"); expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true); }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(menu).toBeFocused();
  await tabTo(page, page.getByRole("link", { name: node.name }));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/nodes\/node-1$/);
});

test("Secrets and audit events work from the keyboard", async ({ page }) => {
  await open(page, "/secrets");
  const create = page.getByRole("button", { name: "New secret" }).first();
  await tabTo(page, create);
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await tabTo(page, dialog.getByRole("button", { name: /Registry credential/ }));
  await page.keyboard.press("Space");
  await expect(dialog.getByRole("button", { name: /Registry credential/ })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(create).toBeFocused();

  await page.route("**/api/v1/audit?*", route => route.fulfill({ json: { items: [{ id: 1, actor_id: "user-1", actor_label: "admin", target_available: true, action: "job.create", target_type: "job", target_id: "job-1", metadata: {}, created_at: now }] } }));
  await page.goto("/audit");
  const event = page.getByRole("button", { name: /^Open audit event/ });
  await tabTo(page, event);
  await page.keyboard.press("Space");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(event).toBeFocused();
});
