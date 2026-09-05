import { forwardRef } from "react";
import { useIsPresent, type HTMLMotionProps } from "motion/react";
import * as m from "motion/react-m";
import { motionTransitions } from "@/lib/motion";

type Props = HTMLMotionProps<"div"> & { animated: boolean; direct: boolean; dimmed: boolean };

// Forward the DOM ref so popLayout removes exiting tiles from CSS grid flow.
export const DashboardMotionTile = forwardRef<HTMLDivElement, Props>(function DashboardMotionTile(
  { animated, direct, dimmed, children, ...props }, ref,
) {
  const present = useIsPresent();
  const enabled = animated && !direct;
  return <m.div {...props} ref={ref} layout={enabled}
    data-layout-motion={enabled ? "enabled" : "disabled"}
    aria-hidden={!present} inert={!present}
    initial={enabled ? { opacity: 0 } : false}
    animate={{ opacity: dimmed ? 0.45 : 1 }} exit={{ opacity: 0 }}
    transition={enabled ? { layout: motionTransitions.layout, opacity: motionTransitions.fast } : motionTransitions.instant}>
    {children}
  </m.div>;
});
