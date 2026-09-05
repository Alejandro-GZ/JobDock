import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "ui-baseline.spec.ts",
  outputDir: "./test-results/ui",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 2,
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  expect: { toHaveScreenshot: { animations: "disabled", maxDiffPixelRatio: 0.002 } },
  use: { baseURL: "http://127.0.0.1:4173", browserName: "chromium", locale: "en-US", timezoneId: "UTC", reducedMotion: "reduce", trace: "retain-on-failure" },
  projects: ["light", "dark"].flatMap(colorScheme => [
    { name: `desktop-${colorScheme}`, use: { viewport: { width: 1440, height: 1000 }, colorScheme: colorScheme as "light" | "dark" } },
    { name: `mobile-${colorScheme}`, use: { viewport: { width: 390, height: 844 }, colorScheme: colorScheme as "light" | "dark" } },
  ]),
  webServer: { command: "npm run dev -- --host 127.0.0.1 --port 4173 --strictPort", url: "http://127.0.0.1:4173", reuseExistingServer: !process.env.CI },
});
