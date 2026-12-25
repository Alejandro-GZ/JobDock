import { createContext, useContext, useMemo } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { TablePage } from "@/types";
import { filterID, tableFilterQuery, type DashboardFilter, type FilterTarget } from "./dashboard-filters";

export type DashboardFilterContext = {
  jobID: string;
  attemptID: string;
  filters: DashboardFilter[];
  /** False while editing and in previews: widgets then show their own data only. */
  enabled: boolean;
  set: (filter: DashboardFilter) => void;
  toggle: (target: FilterTarget & { origin: string }, value: string, additive?: boolean) => void;
  clear: (target: FilterTarget) => void;
};
const none: DashboardFilter[] = [];
export const DashboardFilters = createContext<DashboardFilterContext | undefined>(undefined);

export function useDashboardFilters() {
  const context = useContext(DashboardFilters);
  return context?.enabled ? context : undefined;
}

/** Column names of a table that some widget already loaded. */
export function loadedTableColumns(client: QueryClient, jobID: string, attemptID: string, name?: string) {
  const pages = client.getQueriesData<TablePage>({ queryKey: ["job-table", jobID, attemptID, name] });
  return pages.find(([, page]) => page?.columns)?.[1]?.columns.map(column => column.name);
}

/** Filters set by other widgets, as query parameters for this widget's table. */
export function useTableFilterQuery(jobID: string, attemptID: string, widgetID: string, name?: string) {
  const client = useQueryClient(), filters = useDashboardFilters()?.filters;
  return filters?.length ? tableFilterQuery(filters, loadedTableColumns(client, jobID, attemptID, name), widgetID) : "";
}
/** Rows a chart asks for: every row of ordinary tables, an even sample in row order of larger ones. */
export const chartRows = "limit=2000&sample=true";
export const withFilters = (query: string, filters: string) => filters ? `${query}&${filters}` : query;

/** Keep the last page on screen while filters change, but never one of another table. */
export function sameTable(key: readonly unknown[]) {
  return <T,>(previous: T | undefined, query?: { queryKey: readonly unknown[] }) => query && key.slice(0, 4).every((part, index) => part === query.queryKey[index]) ? previous : undefined;
}

export type ValueSelection = { field: string; selected: ReadonlySet<string>; toggle: (value: string, additive?: boolean) => void };
/** Lets a chart select values of one column; undefined where selecting is not available. */
export function useValueSelection(widgetID: string, field?: string): ValueSelection | undefined {
  const context = useDashboardFilters();
  return useMemo(() => {
    if (!context || !field) return undefined;
    const target = { scope: "column" as const, field, origin: widgetID };
    return { field, selected: new Set(context.filters.find(item => filterID(item) === filterID(target))?.values), toggle: (value, additive) => context.toggle(target, value, additive) };
  }, [context, field, widgetID]);
}
