# Dashboard editor layout motion

Roadmap point 10 adds Motion layout projection to the existing CSS grid without
changing packing, saved widget coordinates or the drag/resize algorithms.
`DashboardMotionTile` uses the shared layout spring and 150 ms opacity timing.
`AnimatePresence` with `popLayout` removes departing tiles from grid flow while
they fade, allowing surviving tiles to move immediately. Departing controls
are inert and hidden from assistive technology. Stable widget IDs preserve
component identity; template replacements use the same insertion/removal path.

Layout animation is enabled only in edit mode with normal motion preference.
Native widget/library dragging and pointer resizing disable it for every tile,
including previews. Resize disables motion on pointer-down, before the first
size update. Drop, drag-end and resize completion restore the normal policy.
The committed layout already matches the live preview, so there is no artificial
replay of the drag path. Subsequent reflow uses the shared spring. CSS transform
transitions were removed from the tile to avoid competing with Motion.

## Verification

Run from `web/`:

```sh
npm run build
npx vitest run src/components/observability-dashboard.test.tsx src/components/metrics-panel.test.tsx src/components/dashboard-template-picker.test.tsx
npm run test:e2e:routes -- --grep "Dashboard layout operations"
npm run test:e2e:ui -- --grep "Job navigation, dialogs and dashboard"
npm run test:e2e:report
```

Passed: 22 component tests (including template replacement, saving and preview
commit behavior), four production browser cases covering both themes and motion
preferences, four existing desktop/mobile baseline cases with unchanged images,
and the offline report check. Browser cases verify reorder, pointer resize,
insertion, deletion, save results, disabled transforms during direct interaction
and actual reflow transforms followed by settlement. The editor capture was
visually reviewed. Builds and TypeScript pass.

The layout-capable `domMax` feature set is provided locally by the dashboard.
The standalone report shares this component and bundles Motion even though
editing animations are disabled there: report JavaScript grows from 580.02 to
708.07 kB minified (180.91 to 222.81 kB gzip). The report remains self-contained
and its offline browser test passes with no external requests.
