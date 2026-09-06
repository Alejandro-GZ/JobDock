# Selected Magic UI components

Roadmap point 12 adopts a local, percentage-specific adaptation of Magic UI's
Number Ticker in ResourceGauge. Pool Usage and selected node/job telemetry now
animate changing CPU, memory and GPU percentages. Existing Motion dependencies
are reused; there is no new package or runtime registry dependency.

## Selection

| Candidate | Decision |
| --- | --- |
| Number Ticker | Adopt for changing resource percentages. Keep the current font, size and inherited theme colors. |
| Animated List | Do not adopt its staged reveal/reversal for operational events or audit rows: all available records should remain immediately readable in their existing order. |
| Blur Fade | Defer: the existing shared fade transitions already cover panels without blurring telemetry. |
| Animated Circular Progress | Keep the existing semicircular gauge and threshold gradient; a full-circle replacement would change the established layout. Fix its reduced-motion behavior instead. |
| Terminal | Keep the existing real logs and immediately copyable installation commands; simulated typing adds no operational value here. |

Particles, meteors, globes, shiny text, decorative backgrounds and landing-page
effects are explicitly excluded.

## Behavior and accessibility

The adapted ticker uses upstream's spring/text-subscription approach with the
shared JobDock spring. It starts at the current value, animates subsequent
increases and decreases, clamps visual interpolation to 0–100, and cleans up
its subscription on unmount. There is no delayed reveal or count-up from zero
when reopening telemetry. This local component intentionally accepts percentage
values, not arbitrary counters or decimal formatting.

Animated digits are hidden from assistive technology. A static accessible copy
updates immediately, and the surrounding meter retains its actual resource
value and capacity. No per-frame live announcements are generated. Reduced
motion jumps to the latest value and responds to preference changes without
reload. The existing arc now limits its CSS transition to stroke-dasharray,
uses 220 ms and disables that transition under reduced motion. Missing capacity
and non-finite telemetry show N/A with no ticker or invalid meter value.

## Provenance

Reviewed upstream revision: `1246d6d404c556f03867fc6d447f2867eee8a42b`.
Adapted source: [Magic UI Number Ticker](https://github.com/magicuidesign/magicui/blob/1246d6d404c556f03867fc6d447f2867eee8a42b/apps/www/registry/magicui/number-ticker.tsx).
The upstream MIT license is preserved in `web/src/components/magicui/LICENSE.txt`.
The same revision's Animated List and Animated Circular Progress sources were
reviewed, together with the official [Blur Fade](https://magicui.design/docs/components/blur-fade)
and [Terminal](https://magicui.design/docs/components/terminal) documentation.

## Verification

Run from `web/`:

```sh
npm run build
npm run build-storybook
npm run test:e2e:storybook -- --grep "monitoring-resourcegauge"
npm run test:e2e:ui -- --grep "Overview panels"
npm run test:e2e:routes -- --grep "Magic UI telemetry"
npx vitest run src/components/resource-gauge.test.ts
```

Production browser tests cover both themes and motion preferences with live
mocked polling: CPU/memory increase and decrease, GPU unavailable-to-available
updates, intermediate visual digits under normal motion, immediate digits under
reduced motion, live preference changes, reopening at the current value, meter
semantics, axe and runtime/network error checks. Existing Storybook gauge states
cover normal, high and unavailable usage. Existing Overview baseline images
remain the visual reference for desktop and mobile.

All checks pass: four production cases, six Storybook cases with axe, four
Overview baseline cases without reference updates and three gauge unit tests.
Production application, offline-report and Storybook builds pass. The final
Pool Usage capture was visually reviewed.
