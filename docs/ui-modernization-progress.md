# UI modernization progress

The source roadmap is preserved in [ui-modernization-backlog.md](ui-modernization-backlog.md).
Use its original point numbers (1–61) and phase numbers (0–14; 15 phases total).
Each completed point gets its own verified commit.

## Phase 0 — Baseline

- Point 1: implemented. 56 Chromium E2E cases, 60 checked-in reference images,
  desktop/mobile and light/dark, deterministic API fixtures, runtime error checks
  and a dedicated CI job. See [ui-baseline.md](ui-baseline.md) for coverage,
  limitations and commands. `npm run lint` and the UI suite pass locally.
- Next: phase 1, point 2 — Storybook for React + Vite, existing theme/styles,
  and stories for primitives, tables and the main visualization widgets.

Points 2–61 remain pending. CI execution on GitHub will be confirmed after push;
adding the workflow does not itself constitute a remote CI run.
