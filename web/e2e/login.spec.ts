import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { installFixtures } from "./ui-fixtures";

for (const [device, viewport] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]] as const) {
  test(`Login form ${device}`, { tag: device === "desktop" ? "@dark" : [] }, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    const unexpected = await installFixtures(page), errors: string[] = [], posts: unknown[] = [];
    page.on("pageerror", error => errors.push(error.message));
    let authenticated = false, release: (() => void) | undefined;
    let failure: { status: number; code: string; detail: string } | undefined;
    await page.route("**/api/v1/auth/me", async route => {
      if (authenticated) { await route.fallback(); return; }
      await route.fulfill({ status: 401, json: { code: "unauthorized", detail: "Sign in required" } });
    });
    await page.route("**/api/v1/auth/login", async route => {
      posts.push(route.request().postDataJSON());
      await new Promise<void>(resolve => { release = resolve; });
      if (failure) { await route.fulfill({ status: failure.status, json: failure }); return; }
      authenticated = true;
      await route.fulfill({ json: { user: { id: "user-1" }, csrf_token: "login-fixture" } });
    });
    // Preserve the original destination while refreshing the authenticated user.
    await page.goto("/users");
    const username = page.getByLabel("Username", { exact: true });
    const password = page.getByLabel("Password", { exact: true });
    const submit = page.getByRole("button", { name: "Sign in", exact: true });
    await expect(username).toBeFocused();
    await expect(password).toHaveAttribute("autocomplete", "current-password");
    await page.screenshot({ path: info.outputPath("login-initial.png"), fullPage: true });
    await page.keyboard.press("Tab");
    await expect(password).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(username).toBeFocused();
    await expect(username).toHaveAccessibleDescription("Username is required");
    await expect(password).toHaveAccessibleDescription("Password is required");
    expect(posts).toHaveLength(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await username.fill(" fixture-user ");
    await submit.click();
    await expect(password).toBeFocused();
    expect(posts).toHaveLength(0);
    await password.fill(" p ");

    for (const problem of [
      { status: 401, code: "invalid_credentials", detail: "Invalid username or password" },
      { status: 429, code: "rate_limited", detail: "Too many login attempts" },
      { status: 500, code: "session_failed", detail: "Unable to create session" },
    ]) {
      failure = problem;
      const count = posts.length;
      await password.press("Enter");
      await expect.poll(() => posts.length).toBe(count + 1);
      await expect(page.getByRole("button", { name: "Signing in…" })).toBeDisabled();
      await expect(username).toBeDisabled();
      await expect(password).toBeDisabled();
      await expect(page.locator("form")).toHaveAttribute("aria-busy", "true");
      await expect(page.getByRole("alert")).toHaveCount(0);
      await page.keyboard.press("Enter");
      expect(posts).toHaveLength(count + 1);
      expect(posts[count]).toEqual({ username: " fixture-user ", password: " p " });
      release!();
      await expect(page.getByRole("alert")).toHaveText(problem.detail);
      await expect(submit).toBeEnabled();
      await expect(password).toHaveValue(" p ");
      await expect(username).toHaveValue(" fixture-user ");
    }
    await page.screenshot({ path: info.outputPath("login-server-error.png"), fullPage: true });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    failure = undefined;
    await submit.click();
    await expect.poll(() => posts.length).toBe(4);
    release!();
    await expect(page.getByRole("button", { name: "New user", exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/users$/);
    await expect(page.getByRole("heading", { name: "Sign in to JobDock" })).toHaveCount(0);
    expect(unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}
