import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { installFixtures, node } from "./ui-fixtures";

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  test(`Magic UI telemetry updates (${reducedMotion})`, { tag: reducedMotion === "reduce" ? "@dark" : [] }, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion });
    const unexpected = await installFixtures(page), errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    let usage = 0;
    await page.route("**/api/v1/nodes", route => route.fulfill({ json: { items: [{ ...node, cpu_allocated_millis: usage * 80, memory_allocated_bytes: node.memory_total_bytes * usage / 100,
      gpus: usage ? Array.from({ length: 4 }, (_, index) => ({ uuid: `GPU-${index}`, model: "Fixture GPU", vram_bytes: 8 * 1024 ** 3, allocated: index < Math.round(usage / 25) })) : [],
    }] } }));
    await page.goto("/");
    await page.getByRole("button", { name: "Toggle pool usage" }).click();
    const pool = page.getByRole("region", { name: "Pool usage", exact: true });
    const cpu = pool.getByRole("meter", { name: "CPU utilization" });
    const visual = cpu.locator('[data-magicui="number-ticker"] [aria-hidden="true"]');
    await expect(visual).toHaveText("0");
    await expect(pool.getByRole("img", { name: "GPU utilization: unavailable" })).toContainText("N/A");
    usage = 80;
    const values = await visual.evaluate(element => new Promise<number[]>(resolve => {
      const values: number[] = [];
      const finish = () => { observer.disconnect(); clearTimeout(timer); resolve(values); };
      const observer = new MutationObserver(() => { values.push(Number(element.textContent)); if (element.textContent === "80") finish(); });
      const timer = setTimeout(finish, 7000);
      observer.observe(element, { childList: true, characterData: true, subtree: true });
    }));
    await expect(cpu).toHaveAttribute("aria-valuenow", "6400");
    await expect(visual).toHaveText("80");
    await expect(pool.getByRole("meter", { name: "GPU utilization" }).locator('[data-magicui="number-ticker"] [aria-hidden="true"]')).toHaveText("75");
    expect(values.length).toBeGreaterThan(0);
    if (reducedMotion === "no-preference") expect(values.some(value => value > 0 && value < 80)).toBe(true);
    else expect(values.every(value => value === 80)).toBe(true);
    expect((await new AxeBuilder({ page }).include('[aria-label="Pool usage"]').analyze()).violations).toEqual([]);
    usage = 20;
    await expect(cpu).toHaveAttribute("aria-valuenow", "1600", { timeout: 7000 });
    await expect(visual).toHaveText("20");
    await expect(pool.getByRole("meter", { name: "GPU utilization" }).locator('[data-magicui="number-ticker"] [aria-hidden="true"]')).toHaveText("25");
    await expect(pool.getByRole("meter", { name: "Memory utilization" }).locator('[data-magicui="number-ticker"] [aria-hidden="true"]')).toHaveText("20");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(cpu.locator('path[pathLength="100"]')).toHaveCSS("transition-property", "none");
    usage = 100;
    await expect(visual).toHaveText("100", { timeout: 7000 });
    await page.screenshot({ path: info.outputPath("pool.png") });
    await page.getByRole("button", { name: "Toggle pool usage" }).click();
    await expect(pool).toHaveCount(0);
    await page.getByRole("button", { name: "Toggle pool usage" }).click();
    await expect(visual).toHaveText("100");
    expect(unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}
