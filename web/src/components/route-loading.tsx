import { Skeleton } from "@/components/ui/skeleton";

export function RouteLoading() {
  return <div role="status" aria-label="Loading page" className="space-y-6">
    <span className="sr-only">Loading page…</span>
    <div aria-hidden="true" className="space-y-6">
      <div className="space-y-2"><Skeleton className="motion-reduce:animate-none h-7 w-40"/><Skeleton className="motion-reduce:animate-none h-4 w-60 max-w-full"/></div>
      <div className="space-y-4 rounded-md border bg-card p-4">
        <Skeleton className="motion-reduce:animate-none h-8 w-full"/>
        <Skeleton className="motion-reduce:animate-none h-4 w-3/4"/>
        <Skeleton className="motion-reduce:animate-none h-4 w-1/2"/>
        <Skeleton className="motion-reduce:animate-none h-4 w-2/3"/>
      </div>
    </div>
  </div>;
}
