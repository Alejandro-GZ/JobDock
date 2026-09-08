import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { writeFile } from "node:fs/promises";

test("Heatmap renderer capacity and visual comparison", async ({ page }, info) => {
  test.setTimeout(180000);
  const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
  await page.goto(`/iframe.html?id=evaluation-heatmapcomparison--comparison&viewMode=story&a11yRunner=playwright&globals=theme:${info.project.name}`);
  const surface = page.locator("[data-heatmap-comparison]");
  const measurements: unknown[] = [];
  for (const renderer of ["current", "svg", "canvas"]) {
    await page.getByLabel("Renderer", { exact: true }).selectOption(renderer);
    for (const size of [8, 32, 128]) {
      await page.getByLabel("Size", { exact: true }).selectOption(String(size));
      await expect(surface.locator("svg, canvas").first()).toBeVisible();
      const runs: number[] = [];
      for (let i = 0; i < 3; i++) {
        const output = page.getByLabel("Mount milliseconds"); const previous = await output.getAttribute("data-run");
        await page.getByRole("button", { name: "Measure mount" }).click();
        await expect(output).not.toHaveAttribute("data-run", previous!); await expect(output).not.toHaveAttribute("data-run", "-1");
        runs.push(Number(await output.textContent()));
      }
      measurements.push({ renderer, size, cells: size * size, runsMs: runs, medianMs: [...runs].sort((a,b)=>a-b)[1], nodes: await surface.locator("*").count(), scroll: await surface.locator("svg,canvas").first().evaluate(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})) });
      await page.screenshot({ path: info.outputPath(`${renderer}-${size}.png`), fullPage: true });
    }
    await page.getByLabel("Size", { exact: true }).selectOption("8");
    for (const scenario of ["sequential", "correlation", "nulls", "manual", "gradient", "rectangular"]) {
      await page.getByLabel("Scenario", { exact: true }).selectOption(scenario);
      await expect(surface.locator("svg,canvas").first()).toBeVisible();
      if (renderer === "current") {
        const cells = surface.locator("rect title"); await expect(cells).toHaveCount(scenario === "rectangular" ? 32 : 64);
        await expect(cells.first()).toContainText(scenario === "nulls" ? "No value" : "score");
        if (scenario === "nulls") await expect(surface.locator('rect[data-null="true"]')).toHaveCount(13);
      } else if (scenario === "sequential") {
        const chart = surface.getByRole("img", {name:"ECharts heatmap candidate",exact:true}); const box = (await chart.boundingBox())!;
        await chart.hover({ position: { x: 100 + (box.width - 112) / 16, y: 80 + (box.height - 130) / 16 } });
        await expect(surface.locator(".heatmap-candidate-tooltip")).toContainText("Row 1 × Column 1: 0 · score");
      }
      await page.mouse.move(5,5);
      await page.screenshot({ path: info.outputPath(`${renderer}-${scenario}.png`), fullPage: true });
    }
    const audit = await new AxeBuilder({page}).include("[data-story-surface]").analyze(); expect(audit.violations).toEqual([]);
    await page.setViewportSize({width:390,height:844});
    await page.screenshot({path:info.outputPath(`${renderer}-mobile.png`),fullPage:true});
    await page.setViewportSize({width:1280,height:720});
    await page.getByLabel("Scenario", { exact: true }).selectOption("sequential");
  }
  expect(errors).toEqual([]);
  await writeFile(info.outputPath("measurements.json"), JSON.stringify({theme:info.project.name, viewport:"1280x720", userAgent:await page.evaluate(()=>navigator.userAgent), measurements},null,2));
});
