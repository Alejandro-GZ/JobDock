import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TableCell, TableRow } from "@/components/ui/table";

/** Centered message for a list with nothing to show. */
export function EmptyState({ icon: Icon, title, detail, action }: { icon: LucideIcon; title: string; detail?: string; action?: ReactNode }) {
  return <div className="grid min-h-64 place-items-center px-6 py-10"><div className="flex max-w-sm flex-col items-center text-center">
    <span className="mb-3 grid size-10 place-items-center rounded-full bg-muted"><Icon className="size-5 text-muted-foreground" aria-hidden/></span>
    <h2 className="text-sm font-medium">{title}</h2>
    {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div></div>;
}

type ListQuery = { isPending: boolean; isError: boolean; error: Error | null; refetch: () => unknown };

/**
 * Table rows for a list that is loading, failed or empty; null when there are rows.
 * A failed refresh keeps the rows already on screen.
 */
export function TableState({ query, count, columns, name, empty }: { query: ListQuery; count: number; columns: number; name: string; empty: ReactNode }) {
  if (count > 0) return null;
  if (query.isPending) return <>{Array.from({ length: 4 }, (_, index) => <TableRow key={index} className="hover:bg-transparent" aria-hidden={index > 0}><TableCell colSpan={columns}>{index === 0 && <span role="status" className="sr-only">Loading {name}…</span>}<div className="flex items-center gap-3 py-1"><Skeleton className="size-8 motion-reduce:animate-none"/><div className="flex-1 space-y-1.5"><Skeleton className="h-3 w-36 motion-reduce:animate-none"/><Skeleton className="h-2.5 w-24 motion-reduce:animate-none"/></div><Skeleton className="h-3 w-20 motion-reduce:animate-none"/></div></TableCell></TableRow>)}</>;
  return <TableRow className="hover:bg-transparent"><TableCell colSpan={columns} className="p-0">{query.isError
    ? <EmptyState icon={CircleAlert} title={`Could not load ${name}`} detail={query.error?.message} action={<Button size="sm" variant="outline" onClick={() => query.refetch()}>Try again</Button>}/>
    : empty}</TableCell></TableRow>;
}
