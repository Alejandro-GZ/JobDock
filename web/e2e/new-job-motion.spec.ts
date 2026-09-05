import { expect, test } from "@playwright/test";
import { installFixtures } from "./ui-fixtures";

for (const [device, viewport] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]] as const) {
  test.describe(device, () => {
    test.use({ viewport });
    for (const reducedMotion of ["reduce", "no-preference"] as const) {
      test(`New Job preserves all steps (${reducedMotion})`, async ({ page }, info) => {
        const unexpected = await installFixtures(page), errors: string[] = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.emulateMedia({ reducedMotion });
        await page.goto("/jobs/new");
        const execution = page.getByRole("region", { name: "Execution", exact: true });
        const resources = page.getByRole("region", { name: "Resources", exact: true });
        const environment = page.getByRole("region", { name: "Environment & placement", exact: true });
        const next = page.getByRole("button", { name: "Continue", exact: true });
        await next.click();
        await expect(page.getByText("Job name is required", { exact: true })).toBeVisible();
        await page.getByPlaceholder("nightly-training").fill("Motion job");
        await page.getByPlaceholder("registry.example.com/team/image:tag").fill("python:3.13");
        await page.getByPlaceholder("python train.py --epochs 20").fill("python main.py");
        await page.getByPlaceholder("/workspace").fill("/work");
        await page.getByLabel("Runtime input files").setInputFiles({ name: "input.txt", mimeType: "text/plain", buffer: Buffer.from("fixture") });
        // Preserve element identity, not just React-controlled text values.
        const original = await page.getByPlaceholder("nightly-training").elementHandle();
        await next.click();
        await expect(resources).toBeFocused();
        await expect(resources).toHaveCSS("opacity", "1");
        await expect(execution).toHaveCount(0);
        await page.getByLabel("CPU cores value").fill("2.5");
        await page.getByLabel("Memory unit").selectOption("MiB");
        await page.getByLabel("Memory value", { exact: true }).fill("2048");
        await next.click();
        await expect(environment).toBeFocused();
        await page.getByLabel("environment key", { exact: true }).fill("MODEL");
        await page.getByLabel("environment value", { exact: true }).fill("demo");
        await page.getByRole("button", { name: "Add secret", exact: true }).click();
        await page.getByLabel("Secret target", { exact: true }).fill("config.json");
        await expect(environment).toHaveCSS("opacity", "1");
        await expect.poll(async () => environment.evaluate(panel => Math.abs(panel.getBoundingClientRect().height - panel.parentElement!.getBoundingClientRect().height))).toBeLessThan(1);
        await page.screenshot({ path: info.outputPath("environment.png"), fullPage: true });
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await expect(page.getByLabel("CPU cores value")).toHaveValue("2.5");
        await expect(page.getByLabel("Memory unit")).toHaveValue("MiB");
        await expect(page.getByLabel("Memory value", { exact: true })).toHaveValue("2048");
        await page.getByRole("button", { name: /Execution/ }).click();
        await expect(execution).toBeFocused();
        expect(await original!.evaluate(element => element.isConnected)).toBe(true);
        await expect(page.getByPlaceholder("nightly-training")).toHaveValue("Motion job");
        await expect(page.getByPlaceholder("python train.py --epochs 20")).toHaveValue("python main.py");
        await expect(page.getByPlaceholder("/workspace")).toHaveValue("/work");
        await expect(page.getByRole("button", { name: "Remove input.txt", exact: true })).toBeVisible();
        await next.click();
        await next.click();
        await expect(environment).toHaveCSS("opacity", "1");
        await expect(page.getByLabel("environment value", { exact: true })).toHaveValue("demo");
        await expect(page.getByLabel("Secret target", { exact: true })).toHaveValue("config.json");
        await expect(page.locator('[aria-current="step"]')).toHaveText(/Environment & placement/);
        if (reducedMotion === "reduce") await expect(environment).toHaveCSS("transform", "none");
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        expect(unexpected).toEqual([]);
        expect(errors).toEqual([]);
      });
    }
  });
}
