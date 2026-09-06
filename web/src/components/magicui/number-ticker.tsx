// Adapted from Magic UI Number Ticker (MIT). See LICENSE.txt and docs/magic-ui.md.
import { useLayoutEffect, useRef } from "react";
import { useSpring } from "motion/react";
import { motionTransitions, useMotionPreference } from "@/lib/motion";
import { cn } from "@/lib/utils";

export function NumberTicker({ value, className }: { value: number; className?: string }) {
  const reduced = useMotionPreference(), visual = useRef<HTMLSpanElement>(null);
  const target = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
  const spring = useSpring(target, motionTransitions.layout);
  const format = (number: number) => `${Math.round(Math.min(100, Math.max(0, number)))}`;
  useLayoutEffect(() => {
    const write = (number: number) => { if (visual.current) visual.current.textContent = format(number); };
    const unsubscribe = spring.on("change", write);
    if (reduced) spring.jump(target);
    else spring.set(target);
    write(spring.get());
    return unsubscribe;
  }, [spring, target, reduced]);
  return <span className={cn("tabular-nums", className)} data-magicui="number-ticker">
    <span className="sr-only">{format(target)}</span>
    <span ref={visual} aria-hidden="true">{format(target)}</span>
  </span>;
}
