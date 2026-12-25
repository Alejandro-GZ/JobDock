import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e", testMatch: ["lazy-routes.spec.ts", "overview-motion.spec.ts", "new-job-motion.spec.ts", "dashboard-motion.spec.ts", "motion-primitives.spec.ts", "magic-ui.spec.ts", "forms.spec.ts", "login.spec.ts", "build-forms.spec.ts", "new-job-schema.spec.ts", "new-job-form.spec.ts", "new-job-responsive.spec.ts", "dashboard-cross-filter.spec.ts", "command-palette.spec.ts", "keyboard.spec.ts"], outputDir: "./test-results/routes",
  fullyParallel: true, workers: process.env.CI ? 3 : 2, forbidOnly: Boolean(process.env.CI),
  // Tracing every test costs 15% on a small runner, so CI traces a second attempt. Passing then still fails the run.
  retries: process.env.CI ? 1 : 0, failOnFlakyTests: Boolean(process.env.CI),
  // Annotations show which test failed without opening the job log.
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { baseURL: "http://127.0.0.1:4174", browserName: "chromium", reducedMotion: "reduce", trace: process.env.CI ? "on-first-retry" : "retain-on-failure" },
  // Behavior does not depend on the theme: dark repeats one variant of each flow that checks contrast (@dark).
  projects: ["light", "dark"].map(theme => ({ name: theme, grep: theme === "dark" ? /@dark/ : undefined, use: { colorScheme: theme as "light" | "dark" } })),
  webServer: { command: "npx vite preview --host 127.0.0.1 --port 4174 --strictPort", url: "http://127.0.0.1:4174", reuseExistingServer: false },
});
