import { expect, test } from "@playwright/test";
import { installFixtures, now } from "./ui-fixtures";

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  test(`Dashboard layout operations (${reducedMotion})`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.emulateMedia({ reducedMotion });
    const unexpected = await installFixtures(page), errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    let saved = { id: "dashboard-1", name: "Motion dashboard", sort_order: 0, is_default: true, created_at: now, updated_at: now, schema_version: 1, widgets: ["first", "second"].map((id, index) => ({ id, type: "kpi", grid_columns: 12, size: { columns: 6, rows: 4 }, position: { x: index * 6, y: 0 }, sources: [] })) };
    await page.route("**/api/v1/jobs/job-1/dashboards/dashboard-1", async route => {
      if (route.request().method() === "PUT") saved = { ...saved, ...route.request().postDataJSON() };
      await route.fulfill({ json: saved });
    });
    await page.goto("/jobs/job-1");
    await page.getByRole("tab", { name: "Metrics", exact: true }).click();
    await page.getByRole("button", { name: "Edit dashboard", exact: true }).click();
    const tiles = page.locator("[data-widget-id]"), first = page.locator('[data-widget-id="first"]');
    await expect(tiles).toHaveCount(2);
    const enabled = reducedMotion === "reduce" ? "disabled" : "enabled";
    await expect(first).toHaveAttribute("data-layout-motion", enabled);
    if (reducedMotion === "reduce") await expect(first).toHaveCSS("transition-property", "none");
    const second = page.locator('[data-widget-id="second"]');
    const moveHandle = second.getByRole("button", { name: "Move KPI / Scorecard widget" });
    await expect(second.locator("section")).not.toHaveAttribute("draggable", "true");
    await moveHandle.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(second).toHaveAttribute("data-position", "6,0"); // Collision is blocked.
    await moveHandle.hover();
    const dragBounds = await moveHandle.boundingBox();
    const grid = await second.boundingBox();
    await page.mouse.move(dragBounds!.x + dragBounds!.width / 2, dragBounds!.y + dragBounds!.height / 2);
    await page.mouse.down();
    await page.mouse.move(dragBounds!.x + dragBounds!.width / 2, dragBounds!.y + dragBounds!.height / 2 + grid!.height + 4, { steps: 12 });
    await page.mouse.up();
    await expect(second).not.toHaveAttribute("data-position", "6,0");
    const movedPosition = await second.getAttribute("data-position");
    await expect.poll(() => saved.widgets.find(widget=>widget.id==="second")?.position.y).toBeGreaterThan(0);
    // Keyboard movement shares RGL's bounds/collision policy and commits geometry.
    await moveHandle.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(second).toHaveAttribute("data-position", movedPosition!.replace(/^6,/, "5,"));
    const persistedPosition = await second.getAttribute("data-position");
    await expect.poll(() => saved.widgets.find(widget=>widget.id==="second")?.position.x).toBe(5);
    await page.reload();
    await page.getByRole("tab", { name: "Metrics", exact: true }).click();
    await expect(second).toHaveAttribute("data-position", persistedPosition!);
    await expect(second.getByRole("button", {name: "Move KPI / Scorecard widget"})).toHaveCount(0);
    await page.getByRole("button", { name: "Edit dashboard", exact: true }).click();
    await expect(second).toHaveAttribute("data-position", persistedPosition!);
    const handle = first.getByRole("button", { name: "Drag to resize widget" });
    await handle.hover();
    const bounds = await handle.boundingBox();
    await page.mouse.move(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2);
    await page.mouse.down();
    await expect(first).toHaveAttribute("data-layout-motion", "disabled");
    await page.mouse.move(bounds!.x - 90, bounds!.y + 65, { steps: 4 });
    await expect(first).not.toHaveAttribute("data-size", "6x4");
    const size = await first.getAttribute("data-size");
    await page.mouse.up();
    await expect(first).toHaveAttribute("data-layout-motion", enabled);
    await expect(first).toHaveAttribute("data-size", size!);
    await second.getByRole("button", { name: "Remove widget", exact: true }).click();
    await expect(second).toHaveCount(0);
    await expect(tiles).toHaveCount(1);
    const palette = page.getByRole("complementary", { name: "Widget library" }).locator('[draggable="true"]').filter({ has: page.getByText("Bar plot", { exact: true }) });
    const insertion = await page.evaluateHandle(() => new DataTransfer());
    await palette.dispatchEvent("dragstart", { dataTransfer: insertion });
    await tiles.first().dispatchEvent("dragover", { dataTransfer: insertion });
    await expect(tiles).toHaveCount(2);
    await tiles.first().dispatchEvent("drop", { dataTransfer: insertion });
    await expect(page.locator('[data-widget-type="barplot"]')).toHaveAttribute("data-layout-motion", enabled);
    await expect.poll(() => saved.widgets.length).toBe(2);
    await tiles.evaluateAll(async elements => { await Promise.all(elements.flatMap(element=>element.getAnimations().map(animation=>animation.finished))); });
    await page.screenshot({ path: info.outputPath("editor.png"), fullPage: true });
    expect(unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}
