import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import * as m from "motion/react-m";
import { motionTransitions, useMotionPreference } from "@/lib/motion";

// Keep controls mounted, including browser-owned file inputs, across steps.
export function JobWizardSteps({ step, direction, children }: { step: number; direction: number; children: ReactNode[] }) {
  const reduced = useMotionPreference();
  const panels = useRef<(HTMLElement | null)[]>([]);
  const previous = useRef(step);
  const [height, setHeight] = useState<number>();
  // The first measurement is not a transition: animating it from 0 would slide the actions over the fields.
  const measured = useRef(false);
  useEffect(() => { if (height !== undefined) measured.current = true; }, [height]);
  useLayoutEffect(() => {
    const panel = panels.current[step];
    if (!panel) return;
    const measure = () => setHeight(panel.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    if (previous.current !== step) panel.focus({ preventScroll: true });
    previous.current = step;
    return () => observer.disconnect();
  }, [step]);
  return <m.div className="relative" initial={false} animate={{ height }}
    transition={reduced || !measured.current ? motionTransitions.instant : motionTransitions.normal}>
    {children.map((child, index) => <m.section key={index}
      ref={element => { panels.current[index] = element; }}
      aria-label={["Execution", "Resources", "Environment & placement"][index]}
      hidden={index !== step} aria-hidden={index !== step} inert={index !== step} tabIndex={-1}
      className="absolute inset-x-0 top-0 outline-none"
      initial={false}
      animate={{ opacity: index === step ? 1 : 0, x: reduced || index === step ? 0 : -direction * 8 }}
      transition={reduced ? motionTransitions.instant : motionTransitions.normal}>
      {child}
    </m.section>)}
  </m.div>;
}
