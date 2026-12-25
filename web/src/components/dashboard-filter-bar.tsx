import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { filterDescription, filterID, filterLabel, type DashboardFilter, type FilterTarget } from "@/lib/dashboard-filters";

/** Every active filter, each with its own way out. The status is announced when it changes. */
export function DashboardFilterBar({ filters, onClear, onClearAll }: { filters: DashboardFilter[]; onClear: (target: FilterTarget) => void; onClearAll: () => void }) {
  return <>
    <p role="status" className="sr-only">{filters.length ? `${filters.length} active ${filters.length === 1 ? "filter" : "filters"}: ${filters.map(item => `${filterLabel(item)} ${filterDescription(item)}`).join("; ")}` : ""}</p>
    {!!filters.length && <div role="group" aria-label="Active filters" className="mb-1.5 flex shrink-0 flex-wrap items-center gap-1.5">
      {filters.map(item => <span key={filterID(item)} data-filter={filterID(item)} className="flex h-7 max-w-full items-center gap-1 rounded-md border bg-accent/40 pl-2.5 text-xs">
        <span className="truncate" title={item.values?.join(", ")}><span className="text-muted-foreground">{filterLabel(item)}</span> <span className="font-medium">{filterDescription(item)}</span></span>
        <button type="button" aria-label={`Clear ${filterLabel(item)} filter`} className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onClear(item)}><X className="size-3.5"/></button>
      </span>)}
      <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={onClearAll}>Clear all</Button>
    </div>}
  </>;
}
