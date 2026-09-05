import { useEffect, useState, type ReactNode } from "react";
import type { Preview } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { mswLoader } from "msw-storybook-addon/csf3";
import { setupWorker } from "msw/browser";
import { MotionProvider } from "../src/components/motion-provider";
import { ThemeProvider, useTheme } from "../src/components/theme-provider";
import { TooltipProvider } from "../src/components/ui/tooltip";
import { tableHandlers } from "../src/stories/support/handlers";
import { themes } from "../src/test/fixtures/scenarios";
import "../src/styles.css";
import "./preview.css";

function StoryProviders({ theme, children }: { theme: "light" | "dark"; children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } }));
  const { setTheme } = useTheme();
  useEffect(() => { setTheme(theme); }, [theme]);
  useEffect(() => () => client.clear(), [client]);
  return <QueryClientProvider client={client}><TooltipProvider><MemoryRouter><MotionProvider>{children}</MotionProvider></MemoryRouter></TooltipProvider></QueryClientProvider>;
}

const preview: Preview = {
  globalTypes: { theme: { description: "JobDock color theme", toolbar: { icon: "circlehollow", items: [...themes], dynamicTitle: true } } },
  initialGlobals: {
    theme: "light",
    // Playwright owns axe execution in E2E; concurrent addon scans conflict.
    // Storybook 10 reads this setting from globals, not parameters.
    a11y: { manual: new URLSearchParams(window.location.search).has("a11yRunner") },
  },
  parameters: {
    layout: "fullscreen", controls: { expanded: true },
    a11y: {
      test: "error",
      context: { include: ["[data-story-surface]", '[role="dialog"]', '[role="alertdialog"]', '[role="menu"]', '[role="tooltip"]'] },
    },
  },
  loaders: [mswLoader(async () => {
    const worker = setupWorker(...tableHandlers);
    await worker.start({ quiet: true, onUnhandledRequest(request, print) {
      if (new URL(request.url).pathname.startsWith("/api/")) print.error();
    } });
    return worker;
  })],
  decorators: [(Story, context) => <ThemeProvider><StoryProviders key={context.id} theme={context.globals.theme === "dark" ? "dark" : "light"}><main data-story-surface className="min-h-screen bg-background p-6 text-foreground"><div style={{ width: "100%", maxWidth: 1100, height: context.parameters.widget ? 420 : undefined }}><Story /></div></main></StoryProviders></ThemeProvider>],
};
export default preview;
