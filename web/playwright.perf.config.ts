import { defineConfig } from "@playwright/test";

/** One at a time and against the production build, so the numbers mean something. */
export default defineConfig({
  testDir: "./e2e", testMatch: "dashboard-performance.spec.ts", outputDir: "./test-results/performance",
  workers: 1, retries: 0, timeout: 60_000, reporter: "list",
  use: { baseURL: "http://127.0.0.1:4176", browserName: "chromium", viewport: { width: 1600, height: 1000 } },
  webServer: { command: "npx vite preview --host 127.0.0.1 --port 4176 --strictPort", url: "http://127.0.0.1:4176", reuseExistingServer: false },
});
