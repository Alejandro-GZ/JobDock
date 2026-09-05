# New Job step transitions

Roadmap point 9 adds a 220 ms fade and short horizontal movement to the active
Execution, Resources and Environment & placement panel. The active-step
underline moves with the same shared Motion timing. Reduced motion makes
panel, height and indicator updates immediate.

`JobWizardSteps` keeps all three panels mounted. Inactive panels are hidden
and inert, so browser-owned controls and React state survive navigation while
only the active step participates in keyboard and assistive-technology access.
Step changes focus the named panel without forcing a scroll. Validation and
build preparation still run before advancing.

The panel container animates its measured height. A ResizeObserver follows
the active panel, including added environment rows, secrets and responsive
resizing, so the footer follows changes rather than jumping between heights.
The route uses the lightweight Motion components and `domAnimation` features.

## Verification

From `web/`:

```sh
npm run build
npm run test:e2e:routes -- --grep "New Job preserves"
npm run test:e2e:ui -- --grep "view /jobs/new|New Job retains"
npx vitest run src/views/new-job.test.tsx
```

Passed: eight new production browser cases across desktop/mobile, light/dark
and normal/reduced motion; eight existing baseline cases without reference
changes; and three New Job unit tests. Browser tests check validation, focus,
DOM identity, runtime files, command/directory, CPU and memory units, environment
and secret values across round trips, active-step semantics, dynamic height and
horizontal overflow. Mobile and desktop final-step screenshots were reviewed.
Production application and offline-report builds pass. The browser cases join
the existing production-route CI suite.
