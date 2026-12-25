import { CardSkeleton, DetailSkeleton, FormSkeleton, TableSkeleton, TopologySkeleton } from "@/components/skeletons";

/** Shown while a page's code arrives, shaped like the page that is coming. */
export function RouteLoading({ pathname = "" }: { pathname?: string }) {
  const label = "Loading page";
  if (pathname === "/") return <TopologySkeleton label={label}/>;
  if (pathname.endsWith("/new")) return <div className="mx-auto max-w-2xl"><FormSkeleton label={label}/></div>;
  if (/^\/[^/]+\/[^/]+/.test(pathname)) return <DetailSkeleton label={label}/>;
  return pathname ? <TableSkeleton label={label} rows={8}/> : <CardSkeleton label={label}/>;
}
