import type { Page } from "@playwright/test";

/** Waits for running transitions, so colors and positions are read at rest. Endless animations are ignored. */
export async function settled(page: Page) {
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter(animation => animation.effect?.getComputedTiming().endTime !== Infinity)
    .map(animation => animation.finished.catch(() => undefined))));
}
