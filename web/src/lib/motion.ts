import { useSyncExternalStore } from "react";
import type { MotionProps, TargetAndTransition, Transition } from "motion/react";

// Seconds, matching Motion's transition API.
export const motionDurations = { fast: 0.15, normal: 0.22 } as const;
export const motionTransitions = {
  fast: { type: "tween", duration: motionDurations.fast, ease: [0.2, 0, 0, 1] },
  normal: { type: "tween", duration: motionDurations.normal, ease: [0.2, 0, 0, 1] },
  layout: { type: "spring", stiffness: 380, damping: 34, mass: 1 },
  instant: { type: "tween", duration: 0 },
} satisfies Record<string, Transition>;

/** Pair with AnimatePresence; keep business actions independent of completion. */
export function enterExit(hidden: TargetAndTransition, visible: TargetAndTransition, reduced: boolean, transition: Transition = motionTransitions.normal): MotionProps {
  return { initial: reduced ? false : hidden, animate: visible, exit: hidden, transition: reduced ? motionTransitions.instant : transition };
}

export function motionPresets(reduced: boolean) {
  const fade = enterExit({ opacity: 0 }, { opacity: 1 }, reduced, motionTransitions.fast);
  return {
    fade,
    slide: (direction: "up" | "down" | "left" | "right" = "up"): MotionProps => {
      if (reduced) return fade;
      const axis = direction === "left" || direction === "right" ? "x" : "y";
      const offset = direction === "up" || direction === "left" ? 8 : -8;
      return enterExit({ opacity: 0, [axis]: offset }, { opacity: 1, [axis]: 0 }, false);
    },
    scale: reduced ? fade : enterExit({ opacity: 0, scale: 0.98 }, { opacity: 1, scale: 1 }, false),
    layout: { layout: reduced ? false : "position", transition: { layout: reduced ? motionTransitions.instant : motionTransitions.layout } } satisfies MotionProps,
    panel: enterExit({ height: 0, opacity: 0 }, { height: "auto", opacity: 1 }, reduced),
  };
}

const preferenceQuery = "(prefers-reduced-motion: reduce)";
function subscribePreference(notify: () => void) {
  const media = window.matchMedia(preferenceQuery);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

// Motion 13.2's useReducedMotion snapshots its initial value. Subscribe here so
// switching the OS preference also updates existing panels without a reload.
export function useMotionPreference() {
  return useSyncExternalStore(subscribePreference, () => window.matchMedia(preferenceQuery).matches, () => true);
}

export function useMotionPresets() {
  const reduced = useMotionPreference();
  return { reduced, ...motionPresets(reduced) };
}
