import { beforeEach, vi } from "vitest";

/** jsdom has no layout: report a fixed desktop canvas so the dashboard grid renders. */
export function stubResizeObserver(width = 1200, height = 900) {
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class {
      constructor(private readonly notify: ResizeObserverCallback) {}
      observe(target: Element) { this.notify([{ target, contentRect: { width, height } } as ResizeObserverEntry], this as unknown as ResizeObserver); }
      unobserve() {}
      disconnect() {}
    });
  });
}
