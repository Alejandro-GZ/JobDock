import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  test: {
    exclude: ["e2e/**", "node_modules/**", "dist/**"],
    // Whole-form interaction tests take seconds on a busy machine.
    testTimeout: 15_000,
  },
});
