import { defineConfig } from "@playwright/test";
import { themes } from "./src/test/fixtures/scenarios";

export default defineConfig({
  testDir: "./e2e", testMatch: "storybook.spec.ts", outputDir: "./test-results/storybook",
  fullyParallel: true, workers: 2, forbidOnly: Boolean(process.env.CI),
  // Annotations show which test failed without opening the job log.
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { baseURL: "http://127.0.0.1:6006", browserName: "chromium", trace: "retain-on-failure" },
  projects: themes.map(theme => ({ name: theme, use: { colorScheme: theme } })),
  webServer: { command: "npx vite preview --outDir storybook-static --host 127.0.0.1 --port 6006 --strictPort", url: "http://127.0.0.1:6006", reuseExistingServer: false },
});
