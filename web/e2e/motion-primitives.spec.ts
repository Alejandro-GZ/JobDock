import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { installFixtures } from "./ui-fixtures";

async function checkDialog(page: Page, reduced: boolean) {
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAttribute("data-motion-primitive", "dialog");
  await expect(dialog).toHaveCSS("opacity", "1");
  if (reduced) await expect(dialog).toHaveCSS("transform", "none");
  expect((await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations).toEqual([]);
  for (let index = 0; index < 12; index++) {
    await page.keyboard.press(index < 6 ? "Tab" : "Shift+Tab");
    expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
  }
}

for (const [device, viewport] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]] as const) {
  for (const reducedMotion of ["reduce", "no-preference"] as const) {
    test(`Animated primitives ${device} ${reducedMotion}`, { tag: device === "desktop" && reducedMotion === "reduce" ? "@dark" : [] }, async ({ page }, info) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion });
      const unexpected = await installFixtures(page), errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
      await page.goto("/jobs/job-1");
      await page.getByRole("tab", { name: "Metrics", exact: true }).click();
      await page.getByRole("button", { name: "Edit dashboard", exact: true }).click();
      const configure = page.getByRole("button", { name: "Configure widget data", exact: true });
      if (device === "desktop") {
        // There is room to dock the inspector, so no dialog opens.
        const widget = page.locator("[data-widget-surface]").first();
        await widget.click();
        await configure.first().click();
        await expect(page.getByRole("complementary", { name: "Widget inspector" }).getByRole("tab", { name: "Data" })).toHaveAttribute("aria-selected", "true");
        await expect(page.getByRole("dialog")).toHaveCount(0);
      } else {
        await configure.first().click();
        await expect(page.getByRole("dialog")).toHaveAccessibleName(/Settings ·/);
        await checkDialog(page, reducedMotion === "reduce");
        await page.screenshot({ path: info.outputPath("configuration.png"), fullPage: true });
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(configure.first()).toBeFocused();
      }
      await page.getByRole("button", { name: "Done", exact: true }).click();
      const templates = page.getByRole("button", { name: "Templates", exact: true });
      await templates.click();
      await expect(page.getByRole("textbox", { name: "Search templates" })).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveAccessibleName("Dashboard templates");
      await checkDialog(page, reducedMotion === "reduce");
      await page.getByRole("textbox", { name: "Search templates" }).fill("retained search");
      await page.screenshot({ path: info.outputPath("templates.png"), fullPage: true });
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(templates).toBeFocused();
      await templates.click();
      await expect(page.getByRole("textbox", { name: "Search templates" })).toHaveValue("retained search");
      // Outside click dismisses the modal and releases the page for interaction.
      // Radix starts listening just after the dialog appears, so the first click can come too early.
      await expect(async () => {
        await page.mouse.click(2, 2);
        await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 500 });
      }).toPass({ timeout: 5000 });
      await expect(templates).toBeFocused();
      await expect(page.locator("body")).not.toHaveCSS("pointer-events", "none");
      expect(unexpected).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
}
