# Overview panel motion

Roadmap point 8 applies the shared animation conventions to Pool Usage, Jobs
and selected node/job telemetry. `OverviewPanel` uses an 8 px vertical slide,
the shared layout spring and a 150 ms opacity transition. Pool and Jobs also
animate their height so their toggle follows the panel. `AnimatePresence`
retains each exiting panel until its transition finishes.

State and toggle accessibility update immediately. Exiting panels are inert
and hidden from assistive technology; rapid keyboard toggles can reverse an
animation. Reduced motion uses zero duration. Overview loads `domAnimation`
through `LazyMotion` and the lightweight `m` components.

Telemetry keeps viewport positioning on a separate wrapper so animated
transforms do not overwrite its anchor. Its horizontal bounds include the
desktop sidebar. Selection changes, background deselection, details navigation
and the existing data polling remain available.

## Verification

Run from `web/`:

```sh
npm run build
npm run test:e2e:routes
npm run test:e2e:ui
npx vitest run src/components/resource-topology.test.ts
```

The production route suite includes eight Overview cases covering desktop and
mobile, both themes and both motion preferences, alongside six route-loading
checks. They exercise panel switching, rapid keyboard activation, exit removal,
node/job selection, background deselection and details navigation, and save
panel screenshots. Desktop and mobile telemetry captures were visually checked.
All 14 production checks and two topology unit tests pass.

The baseline run passed 54 of 56 cases; two mobile template captures caught the
lazy loading skeleton. The baseline now waits for the actual template search
field before capture. All four device/theme variants of that case pass on
rerun, without updating reference images.
