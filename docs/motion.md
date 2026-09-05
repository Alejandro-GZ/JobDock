# Animation conventions

Motion 13.2.0 is JobDock's standard for new state, layout and enter/exit
animations. `MotionProvider` supplies the same configuration in the app and
Storybook. Import React APIs from `motion/react` and shared helpers from
`@/lib/motion`; do not add another animation engine.

## Timing and purpose

| Use | Default |
| --- | --- |
| Quick feedback / fade | 150 ms |
| Normal transition / slide / scale / panel | 220 ms |
| Reordering / position changes | Spring: stiffness 380, damping 34, mass 1 |
| Reduced motion | Immediate, no spatial interpolation |

Motion uses seconds: the exported tokens are `0.15` and `0.22`. Keep quick
transitions within 120–180 ms and normal ones within 180–260 ms. Change shared
tokens deliberately rather than scattering magic durations through views.
Springs settle according to their physics rather than a fixed duration.

Animate to explain a user-triggered change or preserve orientation. Avoid
decorative loops, autoplay entrances across entire screens and long staggered
sequences. Never wait for an animation to finish before changing business state,
issuing an action or enabling interaction. Do not disable buttons for animation.

Existing CSS hover/focus/color feedback and Radix transitions remain in place
until their component's roadmap point. Do not apply CSS and Motion animation to
the same property on the same element. Motion does not replace semantic HTML,
Radix focus management or the app's drag/drop behavior.

## Helpers

`useMotionPresets()` returns props to spread onto a `motion` element:

- `fade`: opacity entry/exit, fast timing.
- `slide(direction)`: opacity plus 8 px travel, normal timing. Direction is
  `up` (default), `down`, `left` or `right`.
- `scale`: opacity plus scale from 0.98 to 1, normal timing.
- `layout`: position-only layout animation with the common spring. Change
  layout via React styles/classes and use stable item keys.
- `panel`: height 0 ↔ auto and opacity for expand/collapse. Put padding on an
  inner element and `overflow-hidden` on the animated wrapper.
- `reduced`: the live accessibility preference for additional component logic.

`enterExit(hidden, visible, reduced, transition?)` is the reusable pairing for
custom entrance/exit states. The presets use it internally. Pair with
`AnimatePresence initial={false}` and stable keys; the default simultaneous
presence behavior permits immediate interaction. Use a local presence boundary,
not a whole-page exit gate.

```tsx
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { useMotionPresets } from "@/lib/motion";

function PanelBody() {
  const { panel } = useMotionPresets();
  const present = useIsPresent();
  return <motion.section {...panel} inert={!present} aria-hidden={!present}
    aria-label="Panel details" className="overflow-hidden">
    <div className="p-4">Panel content</div>
  </motion.section>;
}

// In a component: open is regular React state, updated immediately.
// The external trigger uses aria-expanded and restores focus when appropriate.
// <AnimatePresence initial={false}>
//   {open && <PanelBody key="details" />}
// </AnimatePresence>
```

Exiting content remains in the DOM briefly. Mark it inert/hidden to assistive
technology during exit and restore focus to its trigger when closing from
inside. Keep the trigger outside the animated area. Avoid animating a large
chart's dimensions every frame; prefer a wrapper transform or position change.

## Reduced motion

`useMotionPreference()` subscribes to `prefers-reduced-motion` via
`useSyncExternalStore`, including changes while the page is open. The installed
Motion version's `useReducedMotion` takes an initial snapshot, so the shared
hook provides the live subscription. SSR assumes reduced motion until hydration.

The provider reflects this preference in `MotionConfig` and the default
transition. Shared presets also remove slide/scale, disable layout animation,
skip entrance effects and give exits and height changes zero duration. This
explicit handling matters because MotionConfig alone does not disable opacity
or height animation. Use the shared hooks instead of local media queries or
forcing `reducedMotion="never"` in a feature.

## Verification and bundle scope

The six `Foundations/Motion` stories exercise every helper. The Storybook suite
checks both themes, normal/reduced preference, interaction, exit removal,
layout order, live preference changes and axe accessibility. Run from `web/`:

```sh
npm run typecheck-storybook
npm run build-storybook
npm run test:e2e:storybook
npm run build
npm run test:e2e:routes
npm run test:e2e:ui
```

The global provider imports configuration, not a full animated component.
Import `motion` only in consumers so feature code follows its existing chunk.
The local entry grows from 503.35 to 504.44 kB minified (160.44 to 160.91 kB gzip).
For future large animation surfaces, profile before choosing `LazyMotion`;
layout animation requires layout-capable features. Offline report generation
remains independent of the live app's provider. Point 8 applies these conventions
to Overview panels; point 7 establishes the reusable foundation.

Official references: [MotionConfig](https://motion.dev/docs/react-motion-config),
[accessibility](https://motion.dev/docs/react-accessibility) and
[layout animation](https://motion.dev/docs/react-layout-animations).
