import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e", testMatch: ["lazy-routes.spec.ts", "overview-motion.spec.ts", "new-job-motion.spec.ts", "dashboard-motion.spec.ts", "motion-primitives.spec.ts", "magic-ui.spec.ts", "forms.spec.ts", "login.spec.ts", "build-forms.spec.ts", "new-job-schema.spec.ts", "new-job-form.spec.ts", "new-job-responsive.spec.ts", "dashboard-cross-filter.spec.ts", "command-palette.spec.ts", "keyboard.spec.ts"], outputDir: "./test-results/routes",
  fullyParallel: true, workers: 2, forbidOnly: Boolean(process.env.CI),
  use: { baseURL: "http://127.0.0.1:4174", browserName: "chromium", reducedMotion: "reduce", trace: "retain-on-failure" },
  projects: ["light", "dark"].map(theme => ({ name: theme, use: { colorScheme: theme as "light" | "dark" } })),
  webServer: { command: "npx vite preview --host 127.0.0.1 --port 4174 --strictPort", url: "http://127.0.0.1:4174", reuseExistingServer: false },
});
