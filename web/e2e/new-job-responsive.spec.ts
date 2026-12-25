import { expect, test, type Page } from "@playwright/test";
import { settled } from "./settled";
import { installFixtures, job } from "./ui-fixtures";

// Browser zoom shrinks the CSS viewport, so 1280x720 at 125/150/200% is tested at its effective size.
const viewports = {
  "small phone": [320, 568], "phone landscape": [740, 360], "low laptop": [1366, 500], desktop: [1440, 1000],
  "125% zoom": [1024, 576], "150% zoom": [853, 480], "200% zoom": [640, 360],
} as const;

async function expectActionsReachable(page: Page, action: string) {
  for (const position of ["top", "bottom"]) {
    await page.evaluate(place => window.scrollTo(0, place === "top" ? 0 : document.documentElement.scrollHeight), position);
    for (const name of ["Back", action]) {
      const button = page.getByRole("button", { name, exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      // Nothing may be painted over the action.
      if (await button.isEnabled()) expect(await button.evaluate(element => { const box = element.getBoundingClientRect(); return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)); })).toBe(true);
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

for (const [label, [width, height]] of Object.entries(viewports)) {
  test(`New Job completes at ${label} (${width}x${height})`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await installFixtures(page);
    await page.route("**/api/v1/jobs", async route => route.request().method() === "POST" ? route.fulfill({ json: job }) : route.fallback());
    await page.goto("/jobs/new");
    await page.getByLabel("Job name", { exact: true }).fill("Responsive job");
    await page.getByLabel("OCI image", { exact: true }).fill("python:3.13");
    await page.getByLabel("Command", { exact: true }).fill("python train.py");
    await expectActionsReachable(page, "Continue");
    await page.screenshot({ path: info.outputPath("step-1.png") });
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByText("Hardware affinity", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expectActionsReachable(page, "Continue");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByText("Environment variables", { exact: true })).toBeVisible();
    await expectActionsReachable(page, "Create job");
    await page.getByRole("button", { name: "Create job", exact: true }).click();
    await expect(page).toHaveURL(/\/jobs\/job-1$/);
  });
}

test("New Job keeps focused fields above the actions in a low viewport", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await installFixtures(page);
  await page.goto("/jobs/new");
  await expect(page.getByLabel("Job name", { exact: true })).toBeFocused();
  const next = page.getByRole("button", { name: "Continue", exact: true }), bar = page.locator("[data-job-actions]");
  for (let index = 0; index < 20 && !await next.evaluate(element => element === document.activeElement); index++) {
    const covered = () => page.evaluate(() => {
      const active = document.activeElement!, actions = document.querySelector("[data-job-actions]")!;
      return !actions.contains(active) && active.getBoundingClientRect().bottom > actions.getBoundingClientRect().top + 1 ? active.outerHTML.slice(0, 200) : "";
    });
    await expect.poll(covered, { message: `Tab stop ${index}` }).toBe("");
    await page.keyboard.press("Tab");
  }
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  // An invalid submit moves focus to the first field and shows it.
  await expect(page.getByLabel("Job name", { exact: true })).toBeFocused();
  await expect(page.getByLabel("Job name", { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(bar).toBeInViewport({ ratio: 1 });
  // Tabbing past the file picker must not invalidate it.
  await expect(page.locator("#job-inputs")).toHaveAttribute("aria-invalid", "false");
  await page.keyboard.type("Keyboard job");
  await page.keyboard.press("Tab");
  await page.keyboard.type("python:3.13");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.type("python train.py");
  while (!await next.evaluate(element => element === document.activeElement)) await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Hardware affinity", { exact: true })).toBeVisible();
});

test("New Job fits a small phone with a wide font", async ({ page }) => {
  // Without Inter, each system uses its own font, and some are much wider.
  await page.setViewportSize({ width: 320, height: 568 });
  await installFixtures(page);
  await page.goto("/jobs/new");
  await page.addStyleTag({ content: "* { font-family: Verdana, 'DejaVu Sans', sans-serif !important; }" });
  await expect(page.getByLabel("Job name", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("New Job makes room for new content at once", async ({ page }) => {
  await installFixtures(page);
  await page.goto("/jobs/new");
  await expect(page.getByLabel("Job name", { exact: true })).toBeFocused();
  await settled(page);
  // While the form is shorter than its content, the browser cannot scroll the focused field clear of the actions.
  const missing = await page.getByRole("region", { name: "Execution", exact: true }).evaluate(async panel => {
    const message = document.createElement("div");
    message.style.height = "120px";
    panel.append(message);
    for (let frame = 0; frame < 4; frame++) await new Promise(requestAnimationFrame);
    return panel.getBoundingClientRect().height - panel.parentElement!.getBoundingClientRect().height;
  });
  expect(missing).toBeLessThan(1);
});
