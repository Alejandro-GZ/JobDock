import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { installFixtures, now } from "./ui-fixtures";

for (const [device, viewport] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]] as const) {
  test(`Create user form ${device}`, { tag: device === "desktop" ? "@dark" : [] }, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    const unexpected = await installFixtures(page), errors: string[] = [], posts: unknown[] = [];
    let release: (() => void) | undefined, fail = true, reads = 0;
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/api/v1/users", async route => {
      if (route.request().method() === "GET") { reads++; await route.fallback(); return; }
      if (route.request().method() !== "POST") { await route.fallback(); return; }
      const body = route.request().postDataJSON(); posts.push(body);
      await new Promise<void>(resolve => { release = resolve; });
      await route.fulfill(fail ? { status: 409, json: { code: "conflict", detail: "Account already exists" } } : { status: 201, json: { ...body, password: undefined, id: "created-user", created_at: now } });
    });
    await page.goto("/users");
    const open = page.getByRole("button", { name: "New user", exact: true });
    await open.click();
    const dialog = page.getByRole("dialog", { name: "Create user" });
    const username = dialog.getByLabel("Username", { exact: true });
    const password = dialog.getByLabel("Password", { exact: true });
    const role = dialog.getByLabel("Role", { exact: true });
    const submit = dialog.getByRole("button", { name: "Create user", exact: true });
    await expect(username).toBeFocused();
    await expect(role).toHaveValue("member");
    await submit.click();
    await expect(username).toHaveAttribute("aria-invalid", "true");
    await expect(username).toBeFocused();
    await expect(username).toHaveAccessibleDescription("Username must contain between 3 and 64 characters");
    await expect(password).toHaveAccessibleDescription("Password must contain at least 12 characters");
    expect(posts).toHaveLength(0);
    expect((await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations).toEqual([]);
    await username.fill(" fixture-user ");
    await password.fill(" fixture-password ");
    await role.selectOption("admin");
    await password.press("Enter");
    await expect.poll(() => posts.length).toBe(1);
    await expect(dialog.getByRole("button", { name: "Creating…" })).toBeDisabled();
    await expect(username).toBeDisabled();
    await page.keyboard.press("Enter");
    expect(posts).toHaveLength(1);
    expect(posts[0]).toEqual({ username: "fixture-user", password: " fixture-password ", role: "admin" });
    release!();
    await expect(dialog.getByRole("alert")).toHaveText("Account already exists");
    await expect(password).toHaveValue(" fixture-password ");
    await expect(role).toHaveValue("admin");
    await expect(submit).toBeEnabled();
    await page.screenshot({ path: info.outputPath("server-error.png"), fullPage: true });
    expect((await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations).toEqual([]);
    fail = false;
    const previousReads = reads;
    await submit.click();
    await expect.poll(() => posts.length).toBe(2);
    release!();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => reads).toBeGreaterThan(previousReads);
    await expect(open).toBeFocused();
    await open.click();
    await expect(username).toHaveValue("");
    await expect(password).toHaveValue("");
    await expect(role).toHaveValue("member");
    await username.fill("discarded");
    await page.keyboard.press("Escape");
    await open.click();
    await expect(username).toHaveValue("");
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    expect(unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}
