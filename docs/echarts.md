# ECharts engine boundary (point 25)

`web/src/components/charts/echart.tsx` exports the internal `<EChart />` wrapper.
Apache ECharts is pinned to 6.1.0; no third-party React wrapper is used.

```tsx
<EChart
  label="Validation accuracy by epoch"
  option={option}
  loading={query.isLoading}
  style={{ height: 360 }}
/>
```

`label` is required and supplies the chart's accessible name. `option` is an
EChartsOption owned by the caller. `theme` accepts an ECharts registered theme
name or theme object; omit it for the reactive JobDock theme. Memoize custom theme
objects because changing their identity recreates the instance. `renderer`
defaults to `svg` and also supports `canvas`. The container fills its parent's
width, defaults to 320px high and accepts `style`/`className` for sizing.

The wrapper initializes only when its container has positive width and height.
A ResizeObserver handles CSS layout changes and the appearance of hidden panels.
It disconnects and disposes the engine on unmount or theme/renderer replacement,
including React StrictMode's setup/cleanup cycle. This follows the official
[container and disposal guidance](https://echarts.apache.org/handbook/en/concepts/chart-size/).

Pass a complete option on each update: `setOption` uses `notMerge: true`, so
removed series or settings do not survive a React update. This intentionally
resets engine interaction state such as zoom; widgets needing persistence must
include that state in their options. Updates do not recreate the instance.
While hidden and not yet initialized, the latest options and loading state are
retained for the first render.

Loading uses the engine overlay and an accessible status message. The shared
JobDock motion preference reacts to OS changes: reduced motion disables option
and series animations, universal transitions and the loading spinner. Resize
animations always have zero duration. Options are copied before overriding
animation settings; normal preferences restore caller settings. Custom render
functions, graphic keyframes and timeline autoplay must independently honor
the same preference when future widgets introduce them.

Point 25 provides lifecycle infrastructure; point 26 adds the JobDock theme.
EvaluationCurveWidget is the first production/offline consumer (point 27).
Domain adapters should continue to build models
separately from the ECharts option renderer.

## Validation

Five unit tests cover option replacement, loading changes, deferred initialization,
resize, callback cleanup after disposal, StrictMode, theme/renderer replacement,
and live motion preference changes without mutating caller options. Storybook
contains basic, loading, dark, canvas, empty and interactive lifecycle stories.
Browser coverage checks SVG/canvas rendering, hidden panel reveal, option/theme
updates, loading, mobile resize, unmount/remount and axe accessibility in both
application themes. The fifth test verifies inherited theme updates without
reinitialization or option replacement, and observer cleanup on unmount.

Commands from `web`:

```text
npm run lint
npm run typecheck-storybook
npx vitest run src/components/charts/echart.test.tsx
npm run build
npm run build-storybook
npm run test:e2e:storybook -- --grep "charts-echart|EChart lifecycle|EChart JobDock"
```

## JobDock theme (point 26)

`web/src/lib/charts/echarts-theme.ts` centralizes the mapping. CSS variables are
resolved in the chart's DOM scope, then converted from browser colors (including
OKLCH) to numeric sRGB for consistent SVG/canvas drawing and engine color math.
No widget needs its own light/dark color constants.

| Design token | ECharts use |
| --- | --- |
| `--card` | Chart/grid background and loading mask |
| `--foreground` | Text, titles, legend and emphasis labels |
| `--muted-foreground` | Axis names/labels, subtitles, inactive legend |
| `--border` | Grid border, axis lines/ticks, split lines, tooltip border |
| `--muted` | Alternating split-area background |
| `--popover`, `--popover-foreground` | Tooltip and axis-pointer labels |
| `--chart-1` through `--chart-5` | Series palette |
| `--ring` | Emphasis borders/lines for line, bar, scatter, heatmap and pie |
| `--primary` | Loading indicator |

The chart also inherits the computed font family. Category, value, time and log
axes share the same mapping. Explicit colors in widget options take precedence
over theme defaults, as do explicit `theme` props over automatic JobDock theming.

A scoped MutationObserver watches ancestor class/style changes. It updates the
existing engine with `setTheme` only when resolved tokens change, preserving
options and instance identity. Hidden charts retain the current theme before
initialization. Loading overlays update alongside the theme. Observers disconnect
on unmount. This uses ECharts 6's
[dynamic theme support](https://echarts.apache.org/handbook/en/basics/release-note/v6-feature/).
The app ThemeProvider now listens for OS color-scheme changes while in system
mode and removes that listener when leaving system mode or unmounting.

The `JobDockTheme` story exercises both renderers. Browser checks compare actual
canvas background pixels, SVG palette fills and tooltip backgrounds; they switch
light/dark/system, change a CSS palette token, and verify unchanged instance IDs.
Arbitrary stylesheet replacement without a class/style change is not observed;
JobDock's theme controls use the observed root class/style mechanism.
