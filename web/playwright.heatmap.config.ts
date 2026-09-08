import { defineConfig } from "@playwright/test";
import base from "./playwright.storybook.config";
export default defineConfig({ ...base, testMatch: "heatmap-evaluation.spec.ts", outputDir: "./test-results/heatmap-evaluation", workers: 1, fullyParallel: false });
