import { expect, test } from "@playwright/test";
import { installFixtures, job } from "./ui-fixtures";

for (const [device, viewport] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]] as const) {
  test(`New Job schema blocks invalid submission ${device}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const unexpected = await installFixtures(page), posts: unknown[] = [];
    await page.route("**/api/v1/jobs", async route => {
      if (route.request().method() !== "POST") { await route.fallback(); return; }
      posts.push(route.request().postDataJSON());
      await route.fulfill({ json: job });
    });
    await page.goto("/jobs/new");
    await page.getByLabel("Job name", { exact: true }).fill("Schema job");
    await page.getByLabel("OCI image", { exact: true }).fill("python:3.13");
    const next = page.getByRole("button", { name: "Continue", exact: true });
    await next.click();
    await page.getByLabel("CPU cores value").fill("0");
    await next.click();
    const submit = page.getByRole("button", { name: "Create job", exact: true });
    await submit.click();
    await expect(page.getByText("CPU request must be positive", { exact: true })).toBeVisible();
    expect(posts).toHaveLength(0);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.getByLabel("CPU cores value").fill("1");
    await next.click();
    await page.getByLabel("environment key", { exact: true }).fill("MODEL");
    await page.getByRole("button", { name: "Add row", exact: true }).first().click();
    await page.getByLabel("environment key", { exact: true }).nth(1).fill(" MODEL ");
    await submit.click();
    await expect(page.getByText("Duplicate key", { exact: true }).last()).toBeVisible();
    expect(posts).toHaveLength(0);
    await page.getByLabel("environment key", { exact: true }).nth(1).fill("OTHER");
    await page.getByRole("button", { name: "Add secret", exact: true }).click();
    await submit.click();
    await expect(page.getByText(/Secret name is required/)).toBeVisible();
    expect(posts).toHaveLength(0);
    await page.getByRole("button", { name: "Remove secret", exact: true }).click();
    await submit.click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toMatchObject({ name: "Schema job", image: "python:3.13", resources: { cpu_millis: 1000 }, environment: { MODEL: "", OTHER: "" }, secret_refs: [] });
    await expect(page).toHaveURL(/\/jobs\/job-1$/);
    expect(unexpected).toEqual([]);
  });
}
