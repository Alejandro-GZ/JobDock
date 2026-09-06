// Animation pattern adapted from ibelick/motion-primitives Dialog (MIT).
// See LICENSE.txt and docs/motion-primitives.md for upstream and adaptations.
import { createContext, useContext, useRef, useState, type ComponentProps, type RefObject } from "react";
import * as Radix from "@radix-ui/react-dialog";
import { AnimatePresence, domAnimation, LazyMotion } from "motion/react";
import * as m from "motion/react-m";
import { X } from "lucide-react";
import { motionTransitions, useMotionPreference } from "@/lib/motion";
import { cn } from "@/lib/utils";

const Context = createContext<{ open: boolean; returnFocus: RefObject<HTMLElement | null> } | null>(null);
export function Dialog({ open, defaultOpen = false, onOpenChange, returnFocusRef, ...props }: ComponentProps<typeof Radix.Root> & { returnFocusRef?: RefObject<HTMLElement | null> }) {
  const [internal, setInternal] = useState(defaultOpen), fallback = useRef<HTMLElement | null>(null);
  const current = open ?? internal;
  return <Context.Provider value={{ open: current, returnFocus: returnFocusRef ?? fallback }}>
    <LazyMotion features={domAnimation} strict><Radix.Root {...props} open={current} onOpenChange={value => { setInternal(value); onOpenChange?.(value); }}/></LazyMotion>
  </Context.Provider>;
}

export const DialogTrigger = Radix.Trigger;
export const DialogClose = Radix.Close;

export function DialogContent({ className, children, onOpenAutoFocus, onCloseAutoFocus, ...props }: ComponentProps<typeof Radix.Content>) {
  const context = useContext(Context), reduced = useMotionPreference();
  if (!context) throw new Error("Animated DialogContent requires an animated Dialog");
  const transition = reduced ? motionTransitions.instant : motionTransitions.fast;
  return <Radix.Portal forceMount><AnimatePresence>
    {context.open && <Radix.Overlay key="overlay" forceMount asChild>
      <m.div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px]" initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition}/>
    </Radix.Overlay>}
    {context.open && <Radix.Content key="content" {...props} forceMount asChild
      onOpenAutoFocus={event => {
        if (!context.returnFocus.current?.isConnected && document.activeElement instanceof HTMLElement) context.returnFocus.current = document.activeElement;
        onOpenAutoFocus?.(event);
      }}
      onCloseAutoFocus={event => {
        onCloseAutoFocus?.(event);
        if (!event.defaultPrevented && context.returnFocus.current?.isConnected) {
          event.preventDefault(); context.returnFocus.current.focus({ preventScroll: true });
        }
      }}>
      <m.div data-motion-primitive="dialog" initial={reduced ? false : "initial"} animate="animate" exit="exit"
        variants={{ initial: { opacity: 0, scale: 0.98 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: reduced ? 1 : 0.98 } }}
        transition={transition}
        className={cn("fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-lg border bg-background p-5 shadow-xl", className)}>
        {children}
        <Radix.Close className="absolute right-4 top-4 text-muted-foreground hover:text-foreground"><X className="size-4"/><span className="sr-only">Close</span></Radix.Close>
      </m.div>
    </Radix.Content>}
  </AnimatePresence></Radix.Portal>;
}
