import { useState } from "react";
import { AnimatePresence, motion, useIsPresent, type MotionProps } from "motion/react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@/components/ui/button";
import { enterExit, motionTransitions, useMotionPresets } from "@/lib/motion";

type Kind = "fade" | "slide" | "scale" | "layout" | "enter-exit" | "panel";

function Example({ animation }: { animation: MotionProps }) {
  const present = useIsPresent(), [count, setCount] = useState(0);
  return <motion.div {...animation} role="region" aria-label="Animation example" inert={!present} aria-hidden={!present} className="overflow-hidden">
    <div className="space-y-3 rounded-md border bg-card p-4">
      <p>Animation preserves immediate interaction.</p>
      <Button onClick={() => setCount(value => value + 1)}>Count: {count}</Button>
    </div>
  </motion.div>;
}

function MotionDemo({ kind }: { kind: Kind }) {
  const [open, setOpen] = useState(false), [reversed, setReversed] = useState(false);
  const presets = useMotionPresets();
  const animation = kind === "slide" ? presets.slide() : kind === "scale" ? presets.scale : kind === "panel" ? presets.panel
    : kind === "enter-exit" ? enterExit({ opacity: 0 }, { opacity: 1 }, presets.reduced, motionTransitions.normal) : presets.fade;
  if (kind === "layout") return <div className="max-w-md space-y-4">
    <Button onClick={() => setReversed(value => !value)}>Reverse order</Button>
    <ul className="space-y-2">{(reversed ? ["Gamma", "Beta", "Alpha"] : ["Alpha", "Beta", "Gamma"]).map(item => <motion.li key={item} {...presets.layout} className="rounded-md border bg-card p-3">{item}</motion.li>)}</ul>
  </div>;
  return <div className="max-w-md space-y-4">
    <Button aria-expanded={open} onClick={() => setOpen(value => !value)}>Toggle example</Button>
    <AnimatePresence initial={false}>{open && <Example key="example" animation={animation}/>}</AnimatePresence>
  </div>;
}

const meta = { title: "Foundations/Motion", component: MotionDemo, args: { kind: "fade" } } satisfies Meta<typeof MotionDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Fade: Story = {};
export const Slide: Story = { args: { kind: "slide" } };
export const Scale: Story = { args: { kind: "scale" } };
export const Layout: Story = { args: { kind: "layout" } };
export const EnterExit: Story = { args: { kind: "enter-exit" } };
export const Panel: Story = { args: { kind: "panel" } };
