# Motion Primitives integration

Roadmap point 11 adopts a local adaptation of Motion Primitives' Dialog
animation pattern for widget data configuration, widget appearance settings,
and the dashboard template picker (including its deferred loading dialog).
The source distribution is copied/adapted locally rather than installed as a
runtime package. Existing Motion 13.2 and Radix dependencies are sufficient.

## Evaluation

| Candidate | Decision |
| --- | --- |
| Dialog | Adopt its named animation variants and presence pattern on the three surfaces above, adapted to Radix. |
| Popover / Morphing Popover | Defer: the current target surfaces use dialogs. Adding trigger-to-content morphing would change their presentation without a corresponding interaction need. |
| Animated Tabs / Animated Background | Defer: route/metrics tabs already control lazy loading; no extra tab interaction is needed for these surfaces. |
| Transition Panel | Defer: New Job already preserves mounted fields while animating its active panel; upstream's keyed replacement would remount them. |
| Morphing Dialog | Defer: trigger-to-modal geometry and spring expansion are too prominent for the current editor. |

## Adaptation and semantics

Upstream's Dialog uses a native HTML dialog and its own modal lifecycle.
JobDock retains Radix Root, Portal, Overlay, Content and Close, along with
existing Radix Title and Description. Radix continues to own focus trapping,
Escape, outside dismissal, background interaction and scroll locking. Motion
only controls presence and opacity/scale. Force-mounted Radix parts remain
inside AnimatePresence until the short closing transition completes.

The adaptation uses the shared 150 ms transition and a restrained 0.98 scale
instead of upstream's 0.9. Reduced motion disables both scale and timing.
Current dimensions, typography, colors and layout classes remain in place.
Only the selected consumers import the adapted dialog; the shared UI dialog
is unchanged. Appearance configuration now supplies a hidden description.

Controlled dialogs opened by ordinary buttons record and restore their opener.
The deferred template picker shares that reference between the loading and
loaded dialogs. Consumer autofocus callbacks are still respected. Search and
undo state remain mounted after the picker's first visit.

## Provenance

- Upstream: [ibelick/motion-primitives](https://github.com/ibelick/motion-primitives).
- Reviewed revision: `92586e62a951eb9b6bfd1cc7c8a4e6e2ab6ba17d`.
- Adapted pattern: [Dialog source](https://github.com/ibelick/motion-primitives/blob/92586e62a951eb9b6bfd1cc7c8a4e6e2ab6ba17d/components/core/dialog.tsx).
- Reviewed alternative: [Transition Panel source](https://github.com/ibelick/motion-primitives/blob/92586e62a951eb9b6bfd1cc7c8a4e6e2ab6ba17d/components/core/transition-panel.tsx).
- Upstream MIT license is preserved in `web/src/components/motion-primitives/LICENSE.txt`.

## Verification

Run from `web/`:

```sh
npm run build
npx vitest run src/components/observability-dashboard.test.tsx src/components/dashboard-template-picker.test.tsx src/components/metrics-panel.test.tsx --maxWorkers=1
npm run test:e2e:routes -- --grep "Animated primitives"
npm run test:e2e:ui -- --grep "Job navigation, dialogs and dashboard"
npm run test:e2e:report
```

Eight production browser cases cover desktop/mobile, both themes and normal/
reduced motion. Both primary surfaces receive axe audits without exclusions,
keyboard focus-containment checks, Escape/Cancel/outside dismissal, opener
focus restoration, reopen/state retention and runtime/network error checks.
The 22 component tests and standalone offline-report check pass. Initial
concurrent runs hit timeouts in four component cases and two baseline cases;
the component suite passes with one worker and all four baseline cases pass
on a sequential rerun. Baseline references are unchanged.
