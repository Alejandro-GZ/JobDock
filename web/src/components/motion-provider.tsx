import type { ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { motionTransitions, useMotionPreference } from "@/lib/motion";

export function MotionProvider({ children }: { children: ReactNode }) {
  const reduced = useMotionPreference();
  return <MotionConfig reducedMotion={reduced ? "always" : "never"} transition={reduced ? motionTransitions.instant : motionTransitions.normal}>{children}</MotionConfig>;
}
