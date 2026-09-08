# Heatmap evaluation and decision (point 32)

**Decision: retain the production HeatmapWidget for this roadmap point.**
ECharts canvas is the stronger performance candidate for large matrices, and its
axes/tooltips offer real improvements. The evaluated native heatmap is not yet a
compatible replacement for JobDock's null-cell and custom-gradient semantics.
The roadmap permits migration only when the alternative matches or improves the
existing behavior; that condition has not been met. No production code, API or
saved appearance setting changes in this commit.

## Reproducible comparison

`Evaluation/HeatmapComparison` in Storybook hosts the current React/SVG widget
and isolated ECharts 6.1.0 SVG/canvas candidates. They consume identical
deterministic matrices at 8×8, 32×32 and 128×128 (64, 1,024 and 16,384 cells).
Both candidates have native category axes, visualMap, value labels, confined
item tooltips and a minimum 18px cell capacity with overflow scrolling. They use
the shared JobDock theme. ECharts progressive rendering and animation are off
so the remount measurement covers a completed synchronous draw.

A dedicated Playwright config runs one worker to avoid parallel benchmark
contention. Each size/renderer/theme has three keyed remounts, timed from the
React event through two animation frames after effects. Data and candidate
options are prebuilt; module/network loading is excluded. The current widget
still computes its own layout during rendering. These are end-to-end remount
latencies, including teardown, layout and frame scheduling, not pure draw times
or FPS. Small differences near one frame are not a stable ranking. No automated
wall-clock threshold is imposed on CI.

Measured on Windows / Chromium 151.0.7922.34, desktop viewport 1280×720; mobile
visual checks use 390×844. Raw per-run values and browser information are saved
in [light measurements](assets/heatmap-evaluation/light.json) and
[dark measurements](assets/heatmap-evaluation/dark.json).

| Matrix | Current median ms, light / dark | ECharts SVG ms, light / dark | ECharts canvas ms, light / dark | DOM nodes, current / SVG / canvas |
| --- | ---: | ---: | ---: | ---: |
| 8×8 | 26.7 / 23.0 | 32.4 / 33.4 | 32.5 / 29.9 | 289 / 367 / 10 |
| 32×32 | 38.9 / 68.5 | 51.8 / 40.9 | 33.4 / 35.9 | 3,111 / 1,269 / 10 |
| 128×128 | 868.6 / 735.8 | 472.6 / 427.3 | 215.4 / 190.2 | 49,193 / 16,631 / 10 |

Canvas is approximately 3.9–4.0 times faster for the largest tested matrix and
keeps a bounded DOM. That is a reason to revisit migration, not evidence that
all persisted heatmap appearances already match. Large canvases still allocate
pixel buffers; bounded DOM does not imply constant memory.

## Functional and visual findings

| Area | Current | Native candidate | Assessment |
| --- | --- | --- | --- |
| Sequential values | Square cells, values for suitable sizes | Native rectangular cells, readable values on 8×8 | Both usable; candidate needs the existing size-dependent value-label policy for intermediate sizes. |
| Correlation | Fixed [-1, 1], diverging color mapping | Same domain and three-stop diverging mapping | Native support fits. |
| Manual scale | Persisted min/max with clamped color calculation | visualMap min/max | Rendered and captured at [0.2, 0.8]; edge/out-of-range parity should be asserted before migration. |
| Nulls | Explicit hatched cell plus “No value” tooltip | Blank cell; no item tooltip | Fails semantic parity. A null overlay/decal layer is needed, not replacement with numeric zero. |
| Nonuniform gradients | Preserves stop offsets, including 0.15 | Native inRange color list distributes colors uniformly | Fails color parity. A stop-aware adapter or explicit per-cell colors is needed. |
| Long labels | Small/overlapping rotated labels in the tested current layout | Better separation on desktop/mobile | Candidate advantage; current label layout has visible limitations. |
| Tooltips | Native SVG title, including null status | Confined ECharts tooltip verified with row/column/value/unit | Candidate improves normal-cell interaction; null handling still missing. |
| Dark mode | Theme text and null hatch, fixed color ramp | Shared engine theme and automatic value-label contrast | Both render; canvas candidate improves dark-cell value contrast. |
| Dense data | Minimum cell size and scroll, high DOM cost | Scroll with substantially fewer nodes | Canvas is the preferred future direction. |

The prototype tests native features rather than implementing every missing
compatibility layer. These gaps are limits of this candidate, not claims that
ECharts cannot implement them. JobDock's production component also has known
visual weaknesses: long labels can overlap, and its compact color bar only
shows gradient endpoints. Keeping it now does not declare it universally better.

The native [visualMap documentation](https://echarts.apache.org/handbook/en/concepts/visual-map/)
explains the visual mapping primitive used in the prototype. The installed
ECharts 6.1.0 HeatmapView skips empty/NaN value cells; the candidate omits null
observations instead of encoding them as a false numeric measurement.

## Saved visual evidence

Each pair comes from identical data and theme. Screenshots show the complete
widget, including current shortcomings, rather than cropped favorable regions.
The benchmark control's displayed time belongs to the last measured remount;
scenario screenshots are visual evidence, not separate timing samples.

| Case | Current | Canvas candidate |
| --- | --- | --- |
| Nulls, light | [Current](assets/heatmap-evaluation/light-current-nulls.png) | [Canvas](assets/heatmap-evaluation/light-canvas-nulls.png) |
| Nulls, dark | [Current](assets/heatmap-evaluation/dark-current-nulls.png) | [Canvas](assets/heatmap-evaluation/dark-canvas-nulls.png) |
| Nonuniform gradient, light | [Current](assets/heatmap-evaluation/light-current-gradient.png) | [Canvas](assets/heatmap-evaluation/light-canvas-gradient.png) |
| Nonuniform gradient, dark | [Current](assets/heatmap-evaluation/dark-current-gradient.png) | [Canvas](assets/heatmap-evaluation/dark-canvas-gradient.png) |
| Long labels, mobile light | [Current](assets/heatmap-evaluation/light-current-mobile.png) | [Canvas](assets/heatmap-evaluation/light-canvas-mobile.png) |
| Long labels, mobile dark | [Current](assets/heatmap-evaluation/dark-current-mobile.png) | [Canvas](assets/heatmap-evaluation/dark-canvas-mobile.png) |

## Gate for a future migration

Use canvas as the candidate and retain explicit null patterns/tooltips, exact
nonuniform stop interpolation, manual-domain edge behavior, cell gaps, label/value
visibility and size rules, square-cell sizing, and full/aggregated resolution
metadata. Verify all saved appearance combinations and the offline report, then
repeat the benchmark with those compatibility layers included. A fast incomplete
prototype is not the final performance estimate for a compatible replacement.

## Validation and commands

Application and Storybook TypeScript checks, Storybook build and all three
existing HeatmapWidget unit tests pass. The two dedicated light/dark browser
runs pass: 54 measured remounts, six scenarios per renderer/theme, desktop/mobile
screenshots, normal-cell tooltip assertions, current null assertions, no page
errors and axe audits. Axe does not validate canvas text contrast or null
semantics; those findings come from source/visual inspection. The prototype is
only imported by Storybook; production and report rendering remain unchanged.

From `web`:

```text
npm run lint
npm run typecheck-storybook
npx vitest run src/components/heatmap-widget.test.tsx
npm run build-storybook
npx playwright test --config playwright.heatmap.config.ts
```

Timing JSON and all captures are regenerated under `web/test-results/heatmap-evaluation`.
The selected evidence above is committed so the decision remains reviewable.
