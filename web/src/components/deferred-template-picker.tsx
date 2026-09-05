import { lazy, Suspense, useEffect, useState, type ComponentProps } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RouteLoading } from "@/components/route-loading";

const DashboardTemplatePicker = lazy(() => import("@/components/dashboard-template-picker").then(module => ({ default: module.DashboardTemplatePicker })));

export function DeferredTemplatePicker(props: ComponentProps<typeof DashboardTemplatePicker>) {
  // Keep the picker mounted after its first visit to preserve search and undo state.
  const [visited, setVisited] = useState(props.open);
  useEffect(() => { if (props.open) setVisited(true); }, [props.open]);
  if (!props.open && !visited) return null;
  return <Suspense fallback={<Dialog open={props.open} onOpenChange={props.onOpenChange}>
    <DialogContent><DialogHeader><DialogTitle>Dashboard templates</DialogTitle><DialogDescription>Loading available templates…</DialogDescription></DialogHeader><RouteLoading/></DialogContent>
  </Dialog>}><DashboardTemplatePicker {...props}/></Suspense>;
}
