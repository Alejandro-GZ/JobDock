import type { ReactNode } from "react";
import { CircleAlert, RefreshCw } from "lucide-react";
import { EmptyState, framedState } from "@/components/empty-state";
import { SkeletonRow } from "@/components/skeletons";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";

export type AsyncQuery<T = unknown> = { data?: T; isPending: boolean; isError: boolean; isFetching?: boolean; error: Error | null; refetch: () => unknown };

export function ErrorState({ query, name, secondaryAction, className }: { query: Pick<AsyncQuery, "error" | "refetch" | "isFetching">; name: string; secondaryAction?: ReactNode; className?: string }) {
  return <div role="alert"><EmptyState icon={CircleAlert} title={`Could not load ${name}`} description={query.error?.message} className={className} secondaryAction={secondaryAction}
    action={<Button size="sm" variant="outline" disabled={query.isFetching} onClick={() => query.refetch()}>Try again</Button>}/></div>;
}
/** Shown beside data that could not be refreshed: what is on screen may be old. */
export function StaleNotice({ query, name }: { query: Pick<AsyncQuery, "error" | "refetch">; name: string }) {
  return <div role="alert" className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-1.5 text-xs"><CircleAlert className="size-3.5 shrink-0 text-amber-600" aria-hidden/><span className="min-w-0 flex-1 truncate">Could not refresh {name}, showing the last version received. {query.error?.message}</span><Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => query.refetch()}><RefreshCw className="size-3"/>Try again</Button></div>;
}

/**
 * One query, four outcomes: skeleton, error with retry, empty, or the data.
 * Data already received stays on screen, marked as old, when a later refresh fails.
 */
export function AsyncState<T>({ query, name, skeleton, empty, isEmpty, errorAction, framed, children }: {
  query: AsyncQuery<T>;
  name: string;
  skeleton: ReactNode;
  empty?: ReactNode;
  isEmpty?: (data: T) => boolean;
  errorAction?: ReactNode;
  framed?: boolean;
  children: (data: T) => ReactNode;
}) {
  if (query.data === undefined) return query.isError ? <ErrorState query={query} name={name} secondaryAction={errorAction} className={framed ? framedState : undefined}/> : skeleton;
  const stale = query.isError && <StaleNotice query={query} name={name}/>;
  return <>{stale}{empty !== undefined && isEmpty?.(query.data) ? empty : children(query.data)}</>;
}

/** The same outcomes as table rows; null when there are rows to show. */
export function TableState({ query, count, columns, name, empty }: { query: AsyncQuery; count: number; columns: number; name: string; empty: ReactNode }) {
  if (count > 0) return null;
  if (query.isPending) return <>{Array.from({ length: 4 }, (_, index) => <TableRow key={index} className="hover:bg-transparent" aria-hidden={index > 0}><TableCell colSpan={columns}>{index === 0 && <span role="status" className="sr-only">Loading {name}…</span>}<div className="flex items-center gap-3 py-1"><SkeletonRow/></div></TableCell></TableRow>)}</>;
  return <TableRow className="hover:bg-transparent"><TableCell colSpan={columns} className="p-0">{query.isError ? <ErrorState query={query} name={name}/> : empty}</TableCell></TableRow>;
}
