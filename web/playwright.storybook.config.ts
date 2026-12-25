import { defineConfig } from "@playwright/test";
import { themes } from "./src/test/fixtures/scenarios";

export default defineConfig({
  testDir: "./e2e", testMatch: "storybook.spec.ts", outputDir: "./test-results/storybook",
  fullyParallel: true, workers: process.env.CI ? 3 : 2, forbidOnly: Boolean(process.env.CI),
  // Tracing every test costs 15% on a small runner, so CI traces a second attempt. Passing then still fails the run.
  retries: process.env.CI ? 1 : 0, failOnFlakyTests: Boolean(process.env.CI),
  // Annotations show which test failed without opening the job log.
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { baseURL: "http://127.0.0.1:6006", browserName: "chromium", trace: process.env.CI ? "on-first-retry" : "retain-on-failure" },
  // Behavior does not depend on the theme: dark runs the stories and the overlays (@dark), where contrast can differ.
  projects: themes.map(theme => ({ name: theme, grep: theme === "dark" ? /@dark/ : undefined, use: { colorScheme: theme } })),
  webServer: { command: "npx vite preview --outDir storybook-static --host 127.0.0.1 --port 6006 --strictPort", url: "http://127.0.0.1:6006", reuseExistingServer: false },
});
