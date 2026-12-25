import { Dialog, DialogContent } from "@/components/motion-primitives/dialog";
import { lazy, Suspense, useEffect, useState, useRef, type ComponentProps } from "react";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CardSkeleton } from "@/components/skeletons";

const DashboardTemplatePicker = lazy(() => import("@/components/dashboard-template-picker").then(module => ({ default: module.DashboardTemplatePicker })));

export function DeferredTemplatePicker(props: ComponentProps<typeof DashboardTemplatePicker>) {
  const returnFocusRef = useRef<HTMLElement | null>(null);
  // Keep the picker mounted after its first visit to preserve search and undo state.
  const [visited, setVisited] = useState(props.open);
  useEffect(() => { if (props.open) setVisited(true); }, [props.open]);
  if (!props.open && !visited) return null;
  return <Suspense fallback={<Dialog returnFocusRef={returnFocusRef} open={props.open} onOpenChange={props.onOpenChange}>
    <DialogContent><DialogHeader><DialogTitle>Dashboard templates</DialogTitle><DialogDescription>Loading available templates…</DialogDescription></DialogHeader><CardSkeleton label="Loading page"/></DialogContent>
  </Dialog>}><DashboardTemplatePicker {...props} returnFocusRef={returnFocusRef}/></Suspense>;
}
