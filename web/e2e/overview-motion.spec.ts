import { expect, test } from "@playwright/test";
import { installFixtures } from "./ui-fixtures";

for (const [device, viewport] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]] as const) {
  test.describe(device, () => {
    test.use({ viewport });
    for (const preference of ["reduce", "no-preference"] as const) {
      test(`Overview panels animate and remain usable (${preference})`, async ({ page }, info) => {
        const unexpected = await installFixtures(page), errors: string[] = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.emulateMedia({ reducedMotion: preference, colorScheme: info.project.name as "light" | "dark" });
        await page.goto("/");
        await expect(page.locator(".react-flow__viewport")).toHaveCSS("visibility", "visible");
        const pool = page.getByRole("button", { name: "Toggle pool usage", exact: true });
        const jobs = page.getByRole("button", { name: "Toggle active and recent jobs", exact: true });
        await pool.click();
        const poolPanel = page.getByRole("region", { name: "Pool usage", exact: true });
        await expect(poolPanel).toHaveCSS("opacity", "1");
        await expect(poolPanel).toBeInViewport();
        await expect(poolPanel.getByRole("meter", { name: "CPU utilization" })).toBeVisible();
        if (preference === "reduce") await expect(poolPanel).toHaveCSS("transform", "none");
        await page.screenshot({ path: info.outputPath("pool.png") });

        // Switching panels updates state immediately, independently of exits.
        await jobs.click();
        await expect(pool).toHaveAttribute("aria-expanded", "false");
        await expect(poolPanel).toHaveCount(0);
        const jobsPanel = page.getByRole("region", { name: "Active and recent jobs", exact: true });
        await expect(jobsPanel).toHaveCSS("opacity", "1");
        await expect(jobsPanel.getByRole("link", { name: "Training", exact: true })).toBeVisible();
        await page.screenshot({ path: info.outputPath("jobs.png") });
        // Keyboard activation can reverse a spring before it settles.
        await jobs.focus();
        await page.keyboard.press("Enter");
        await page.keyboard.press("Enter");
        await expect(jobs).toHaveAttribute("aria-expanded", "true");
        await expect(jobsPanel).toHaveCSS("opacity", "1");
        await page.keyboard.press("Enter");
        await expect(page.locator("#overview-jobs")).toHaveCount(0);
        await expect(page.locator("#overview-pool")).toHaveCount(0);

        const node = page.locator('.react-flow__node[data-id="resource-node-1"]');
        await node.click();
        const telemetry = page.getByRole("region", { name: "CPU worker telemetry", exact: true });
        await expect(telemetry).toHaveCSS("opacity", "1");
        await expect(telemetry).toBeInViewport();
        const bounds = await telemetry.boundingBox();
        expect(bounds!.x).toBeGreaterThanOrEqual(device === "desktop" ? 64 : 0);
        await expect(telemetry.getByRole("button", { name: "Open CPU worker" })).toBeVisible();
        if (preference === "reduce") await expect(telemetry).toHaveCSS("transform", "none");
        await page.screenshot({ path: info.outputPath("telemetry.png") });
        await page.mouse.click(viewport.width - 24, 180);
        await expect(page.locator('[aria-label="CPU worker telemetry"]')).toHaveCount(0);
        await node.click();
        await expect(telemetry).toHaveCSS("opacity", "1");
        await page.locator('.react-flow__node[data-id="job-job-1"]').click();
        const jobTelemetry = page.getByRole("region", { name: "Training telemetry", exact: true });
        await expect(jobTelemetry).toHaveCSS("opacity", "1");
        await expect(telemetry).toHaveCount(0);
        await jobTelemetry.getByRole("button", { name: "Open Training" }).click();
        await expect(page).toHaveURL(/\/jobs\/job-1$/);
        await expect(page.getByRole("heading", { name: "Training", exact: true })).toBeVisible();
        expect(unexpected).toEqual([]);
        expect(errors).toEqual([]);
      });
    }
  });
}
