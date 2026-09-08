# ECharts engine boundary (point 25)

`web/src/components/charts/echart.tsx` exports the internal `<EChart />` wrapper.
Apache ECharts is pinned to 6.1.0; no third-party React wrapper is used.

```tsx
<EChart
  label="Validation accuracy by epoch"
  option={option}
  loading={query.isLoading}
  theme="dark"
  style={{ height: 360 }}
/>
```

`label` is required and supplies the chart's accessible name. `option` is an
EChartsOption owned by the caller. `theme` accepts an ECharts registered theme
name or theme object; omit it for the engine default. Memoize custom theme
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

This point provides lifecycle infrastructure. The JobDock ECharts palette and
CSS-variable mapping belong to point 26. Existing widgets and the offline report
do not import this engine yet. Domain adapters should continue to build models
separately from the ECharts option renderer.

## Validation

Four unit tests cover option replacement, loading changes, deferred initialization,
resize, callback cleanup after disposal, StrictMode, theme/renderer replacement,
and live motion preference changes without mutating caller options. Storybook
contains basic, loading, dark, canvas, empty and interactive lifecycle stories.
Browser coverage checks SVG/canvas rendering, hidden panel reveal, option/theme
updates, loading, mobile resize, unmount/remount and axe accessibility in both
application themes.

Commands from `web`:

```text
npm run lint
npm run typecheck-storybook
npx vitest run src/components/charts/echart.test.tsx
npm run build
npm run build-storybook
npm run test:e2e:storybook -- --grep "charts-echart|EChart lifecycle"
```
