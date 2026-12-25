import { mergeConfig } from "vite";
import { visualizer } from "rollup-plugin-visualizer";
import base from "./vite.config";

/** Same bundle as production, plus a treemap and a manifest for scripts/bundle-report.mjs. */
export default mergeConfig(base, {
  plugins: [visualizer({ filename: "bundle-analysis/treemap.html", template: "treemap", gzipSize: true })],
  build: { outDir: "bundle-analysis/dist", manifest: true, chunkSizeWarningLimit: 700 },
});
