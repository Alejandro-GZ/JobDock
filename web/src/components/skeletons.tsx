import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Placeholders shaped like what they stand for, so nothing jumps when the data arrives. */
function Loading({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return <div role="status" aria-label={label} className={className}><span className="sr-only">{label}</span><div aria-hidden className="contents">{children}</div></div>;
}
const bars = ["h-[35%]", "h-[60%]", "h-[45%]", "h-[80%]", "h-[55%]", "h-[70%]", "h-[40%]"];

export function ChartSkeleton({ label = "Loading chart" }: { label?: string }) {
  return <Loading label={label} className="flex h-full min-h-16 flex-col gap-2 overflow-hidden rounded-md border p-3">
    <Skeleton className="h-3 w-1/3 shrink-0"/><div className="flex min-h-0 flex-1 items-end gap-[6%] border-b border-l px-2">{bars.map(height => <Skeleton key={height} className={cn("flex-1 rounded-b-none", height)}/>)}</div>
  </Loading>;
}
export function TableSkeleton({ label = "Loading table", rows = 6, className }: { label?: string; rows?: number; className?: string }) {
  return <Loading label={label} className={cn("overflow-hidden rounded-md border", className)}>{Array.from({ length: rows }, (_, index) => <div key={index} className="flex items-center gap-3 border-b p-3 last:border-0"><SkeletonRow/></div>)}</Loading>;
}
/** The contents of one list row. Tables put it in a cell of their own. */
export function SkeletonRow() {
  return <><Skeleton className="size-8 shrink-0"/><div className="min-w-0 flex-1 space-y-1.5"><Skeleton className="h-3 w-36 max-w-full"/><Skeleton className="h-2.5 w-24 max-w-full"/></div><Skeleton className="hidden h-3 w-20 sm:block"/></>;
}
export function CardSkeleton({ label = "Loading", className }: { label?: string; className?: string }) {
  return <Loading label={label} className={cn("space-y-4 rounded-md border bg-card p-4", className)}><Skeleton className="h-8 w-full"/><Skeleton className="h-4 w-3/4"/><Skeleton className="h-4 w-1/2"/><Skeleton className="h-4 w-2/3"/></Loading>;
}
export function FormSkeleton({ label = "Loading form", fields = 3 }: { label?: string; fields?: number }) {
  return <Loading label={label} className="space-y-5 rounded-md border p-6">{Array.from({ length: fields }, (_, index) => <div key={index} className="space-y-2"><Skeleton className="h-3 w-28"/><Skeleton className="h-9 w-full"/></div>)}<div className="flex justify-end"><Skeleton className="h-9 w-28"/></div></Loading>;
}
export function DashboardSkeleton({ label = "Loading dashboard" }: { label?: string }) {
  return <Loading label={label} className="grid h-full min-h-64 grid-cols-1 gap-1 overflow-hidden sm:grid-cols-12 sm:grid-rows-[1fr_2fr]">{["sm:col-span-3", "sm:col-span-3", "sm:col-span-6", "sm:col-span-7", "sm:col-span-5"].map((span, index) => <Skeleton key={index} className={cn("min-h-16 opacity-60", span)}/>)}</Loading>;
}
export function TopologySkeleton({ label = "Loading resource map" }: { label?: string }) {
  return <Loading label={label} className="flex h-full items-center justify-center gap-[12%]"><Skeleton className="h-24 w-44"/><div className="space-y-6">{[0, 1, 2].map(index => <Skeleton key={index} className="h-14 w-40"/>)}</div></Loading>;
}
/** Header, summary and body of a detail page. */
export function DetailSkeleton({ label = "Loading page" }: { label?: string }) {
  return <Loading label={label} className="space-y-6"><div className="space-y-2"><Skeleton className="h-7 w-40"/><Skeleton className="h-4 w-60 max-w-full"/></div><div className="space-y-4 rounded-md border bg-card p-4"><Skeleton className="h-8 w-full"/><Skeleton className="h-4 w-3/4"/><Skeleton className="h-4 w-1/2"/><Skeleton className="h-4 w-2/3"/></div></Loading>;
}
