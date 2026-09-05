# UI modernization progress

The source roadmap is preserved in [ui-modernization-backlog.md](ui-modernization-backlog.md).
Use its original point numbers (1–61) and phase numbers (0–14; 15 phases total).
Each completed point gets its own verified commit.

## Phase 0 — Baseline

- Point 1: implemented. 56 Chromium E2E cases, 60 checked-in reference images,
  desktop/mobile and light/dark, deterministic API fixtures, runtime error checks
  and a dedicated CI job. See [ui-baseline.md](ui-baseline.md) for coverage,
  limitations and commands. `npm run lint` and the UI suite pass locally.

## Phase 1 — Component tooling

- Point 2: implemented. Storybook 10.6 with React + Vite, existing Tailwind/theme,
  39 stories covering 19 components, interactive MSW table mocks and a CI smoke
  suite for both themes. See [storybook.md](storybook.md).
- Point 3: implemented. Reusable typed fixtures under `web/src/test/fixtures`,
  loading/empty/error states, 1–5,000 rows, labels/signs/missing/extreme/category
  cases and ML families. The catalog now has 64 stories including time series
  and anomaly markers. Verified locally: 42 fixture tests, 138 Storybook browser
  checks, TypeScript and Storybook build. Fixture/browser checks run in CI.
- Point 4: implemented. Storybook accessibility addon and mandatory axe audits
  across all 64 stories in both themes, with no rule exceptions. Fixed roles,
  names, contrast, nested controls and numeric progress semantics; added keyboard
  and focus tests. Verified: 148 Storybook checks, 56 UI baseline checks, offline
  report, TypeScript and both builds. The 178-test unit suite had one ambiguous
  selector after naming an SVG; its corrected six-test file passes on rerun.
  See [accessibility.md](accessibility.md).

## Phase 2 — Code splitting and initial loading

- Point 5: implemented. 12 lazy route views, eager Dashboard and shared themed
  Suspense skeleton inside the app shell. Entry JavaScript falls from 868.78 to
  503.30 kB (261.51 to 160.43 kB gzip). Verified: production builds, 4 production
  route checks, 56 unchanged UI baseline cases and 2 App tests. See
  [route-loading.md](route-loading.md).
- Point 6: implemented. Metrics loads on tab activation, templates on first
  opening, and 12 heavy renderers on widget use. Job Detail's own route chunk
  falls from 222.76 to 17.15 kB. Verified: builds/types, 6 production route checks,
  56 unchanged UI cases, 23 component tests and the offline report. See
  [job-detail-loading.md](job-detail-loading.md).
- Next: point 7 — introduce Motion and document shared animation conventions
  and helpers, including reduced-motion support.

Points 7–61 remain pending. CI execution on GitHub will be confirmed after push;
adding the workflow does not itself constitute a remote CI run.
