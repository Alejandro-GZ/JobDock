import type { ComponentProps, ReactNode } from "react";
import * as m from "motion/react-m";
import { useIsPresent } from "motion/react";
import { enterExit, motionTransitions, useMotionPreference } from "@/lib/motion";

type Props = Pick<ComponentProps<"section">, "id" | "className" | "onDoubleClick"> & {
  children: ReactNode;
  label: string;
  side: "top" | "bottom";
  collapse?: boolean;
};

export function OverviewPanel({ children, label, side, collapse = false, ...props }: Props) {
  const present = useIsPresent(), reduced = useMotionPreference();
  const hidden = { opacity: 0, y: reduced ? 0 : side === "top" ? -8 : 8, ...(collapse ? { height: 0 } : {}) };
  const visible = { opacity: 1, y: 0, ...(collapse ? { height: "auto" } : {}) };
  const transition = { ...motionTransitions.layout, opacity: motionTransitions.fast };
  return <m.section {...props} {...enterExit(hidden, visible, reduced, transition)}
    aria-label={label} aria-hidden={!present} inert={!present}>
    {children}
  </m.section>;
}
