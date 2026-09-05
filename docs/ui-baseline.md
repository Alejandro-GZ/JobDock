# UI regression baseline

Roadmap phase 0, point 1. Run before changing frontend infrastructure.

```sh
cd web
npm ci
npx playwright install chromium
npm run test:e2e:ui
```

The dedicated `ui-baseline` CI job uses Windows 2022 because checked-in
Chromium reference images were captured on Windows. Font rendering varies
between operating systems; generate additional platform baselines deliberately
before moving this job to Linux. The existing Linux offline-report test remains
independent and unchanged.

The suite runs desktop (1440 × 1000) and mobile (390 × 844), each in light and
dark mode. It covers Overview, Jobs, Job Detail, New Job, Builds, Build Detail,
Nodes, Node Detail, Secrets, Tokens, Users, Audit, the dashboard editor, template
picker and a populated DataGrid. References live in
`web/e2e/ui-baseline.spec.ts-snapshots/`.

Functional assertions cover job navigation, opening/closing Overview panels,
attempt history and template dialogs, dashboard edit mode, and retaining wizard
fields across steps. Every test rejects browser runtime/console errors and
unhandled API requests. Fixtures intercept requests at the network boundary;
the real React views, router, query layer and providers run without a backend.
Time, locale, timezone, viewport and color scheme are fixed. Animations are
disabled for screenshots and reduced motion is requested. This captures the
current responsive layout, including existing limitations, rather than
asserting that the current UI already meets future accessibility goals.

This is a minimum frontend regression baseline, not backend integration
coverage or exhaustive coverage of destructive actions, live streaming and
every widget. Backend lifecycle tests and offline-report E2E remain separate.

## Reviewing changes

CI never updates snapshots. Inspect the HTML report, expected/actual/diff PNGs
and retained traces in the uploaded artifact when a comparison fails. A 0.2%
pixel difference allowance accommodates minor rasterization differences.
Topology uses a stricter 100-pixel allowance and waits for the lazy-loaded graph
to be in the viewport; its CSS transitions are disabled before direct capture.
After reviewing an intentional UI change on Windows, run:

```sh
npm run test:e2e:ui:update
npm run test:e2e:ui
```

Review the changed PNGs before committing them with the corresponding UI
change. Never regenerate images merely to silence a regression. Unknown API
requests require an explicit fixture response; they do not fall through to a
live server.
