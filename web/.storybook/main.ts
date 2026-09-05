import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  stories: ["../src/stories/**/*.stories.tsx"],
  framework: "@storybook/react-vite",
  addons: ["msw-storybook-addon", "@storybook/addon-a11y"],
  staticDirs: ["./public"],
  core: { disableTelemetry: true },
  // Reuse Vite's React, Tailwind 4 and @ alias; never proxy story requests to a backend.
  viteFinal: async config => ({ ...config, server: { ...config.server, proxy: {} } }),
};
export default config;
