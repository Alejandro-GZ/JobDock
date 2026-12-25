import { TableSkeleton } from "@/components/skeletons";
import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { functionalUpdate, type OnChangeFn } from "@tanstack/react-table";
import { DataGridToolbar } from "./data-grid-toolbar";
import { api } from "@/api";
import { cn } from "@/lib/utils";
import { DataTable, dataTableState, type DataTableColumn, type DataTableState } from "./data-table";
import type { DashboardWidget } from "@/lib/dashboard-widgets";
import type { TableRow } from "@/types";
import { filterID } from "@/lib/dashboard-filters";
import { useDashboardFilters, useTableFilterQuery, withFilters } from "@/lib/use-dashboard-filters";

type Props = { jobID: string; attemptID: string; widget: DashboardWidget; onUpdate: (widget: DashboardWidget) => void };
export function DataGridWidget(props: Props) {
  return <Grid key={JSON.stringify([props.jobID, props.attemptID, props.widget.sources[0]?.name])} {...props}/>;
}

function Grid({ jobID, attemptID, widget, onUpdate }: Props) {
  const source = widget.sources[0], pageSize = widget.table_page_size ?? 50;
  const [local, setLocal] = useState(dataTableState), filters = useTableFilterQuery(jobID, attemptID, widget.id, source?.name);
  useEffect(() => {
    setLocal(previous => previous.pagination.pageIndex === 0 ? previous : { ...previous, pagination: { ...previous.pagination, pageIndex: 0 } });
  }, [pageSize, widget.table_sort_by, widget.table_sort_order, filters]);
  const state: DataTableState = {
    ...local,
    pagination: { pageIndex: local.pagination.pageIndex, pageSize },
    sorting: widget.table_sort_by ? [{ id: widget.table_sort_by, desc: widget.table_sort_order === "desc" }] : [],
  };
  const query = withFilters(dataGridQuery(state), filters);
  const result = useQuery({ queryKey: ["job-table", jobID, attemptID, source?.name, query], queryFn: () => api.table(jobID, attemptID, source!.name, query), enabled: !!source, placeholderData: keepPreviousData });
  const available = result.data?.columns, shared = useDashboardFilters();
  const columns = useMemo<DataTableColumn<TableRow>[]>(() => (available ?? []).map(column => ({
    id: column.name, accessorFn: row => row.values[column.name], sortDescFirst: false,
    header: () => <>{column.name}{column.unit && <span className="font-normal text-muted-foreground"> ({column.unit})</span>}</>,
    cell: ({ getValue }) => {
      const value = getValue(), text = formatCell(value);
      if (!shared || value == null || column.type !== "string" && column.type !== "boolean") return <span title={text}>{text}</span>;
      const target = { scope: "column" as const, field: column.name, origin: widget.id }, chosen = shared.filters.some(filter => filterID(filter) === filterID(target) && filter.values?.includes(text));
      // Out of the tab order: a page has hundreds of cells, and a slicer does the same from the keyboard.
      return <button type="button" tabIndex={-1} aria-pressed={chosen} title={`${text}\nFilter the dashboard by this ${column.name}`} className={cn("max-w-full truncate rounded-sm text-left hover:underline", chosen && "bg-primary/15 font-medium text-foreground")} onClick={event => shared.toggle(target, text, event.ctrlKey || event.metaKey || event.shiftKey)}>{text}</button>;
    },
  })), [available, shared, widget.id]);
  const selected = widget.table_columns?.filter(name => available?.some(column => column.name === name));
  state.columnVisibility = Object.fromEntries((available ?? []).map(column => [column.name, !selected?.length || selected.includes(column.name)]));
  const change: OnChangeFn<DataTableState> = updater => {
    const next = functionalUpdate(updater, state);
    setLocal(next);
    const sorting = next.sorting[0], before = state.sorting[0];
    const sortingChanged = sorting?.id !== before?.id || sorting?.desc !== before?.desc;
    const visibilityChanged = (available ?? []).some(column => next.columnVisibility[column.name] !== state.columnVisibility[column.name]);
    if (sortingChanged || visibilityChanged) onUpdate({
      ...widget,
      ...(sortingChanged ? { table_sort_by: sorting?.id, table_sort_order: sorting?.desc ? "desc" : "asc" } : {}),
      ...(visibilityChanged ? { table_columns: (available ?? []).filter(column => next.columnVisibility[column.name] !== false).map(column => column.name) } : {}),
    });
  };
  useEffect(() => {
    if (!result.data || result.isPlaceholderData) return;
    const last = Math.max(0, Math.ceil(result.data.total / pageSize) - 1);
    setLocal(previous => previous.pagination.pageIndex > last ? { ...previous, pagination: { ...previous.pagination, pageIndex: last } } : previous);
  }, [result.data, result.isPlaceholderData, pageSize]);
  if (result.isLoading) return <TableSkeleton className="h-full"/>;
  if (result.isError || !result.data) return <div role="alert" className="grid h-full place-items-center rounded-md border text-xs text-destructive">Table data could not be loaded.</div>;
  return <DataTable mode="server" label={result.data.name + " data grid"} data={result.data.items} columns={columns} getRowId={row => String(row.cursor)}
    rowCount={result.data.total} state={state} onStateChange={change} loading={result.isFetching}
    virtualization={{ threshold: 100, rowSizing: "dynamic", rowHeight: widget.appearance?.density === "compact" ? 20 : widget.appearance?.density === "comfortable" ? 36 : 28, overscan: 8 }}
    presentation={{ density: widget.appearance?.density ?? "normal", striped: widget.appearance?.striped_rows ?? true }}
    renderToolbar={table => <DataGridToolbar table={table} rowCount={result.data!.total} pending={result.isFetching} density={widget.appearance?.density ?? "normal"}
      onDensityChange={density => onUpdate({ ...widget, appearance: { ...widget.appearance, schema_version: 1, density } })}
      onReset={() => {
        setLocal(dataTableState());
        onUpdate({ ...widget, table_sort_by: undefined, table_sort_order: undefined, table_columns: [], appearance: { ...widget.appearance, schema_version: 1, density: "normal" } });
      }}/>} />;
}

export function dataGridQuery(state: DataTableState) {
  const sort = state.sorting[0];
  const params = new URLSearchParams({ limit: String(state.pagination.pageSize), offset: String(state.pagination.pageIndex * state.pagination.pageSize), order: sort?.desc ? "desc" : "asc" });
  if (sort) params.set("sort", sort.id);
  for (const filter of state.columnFilters) if (filter.value !== "" && filter.value != null) params.append("search", filter.id + "=" + String(filter.value));
  return params.toString();
}
export function formatCell(value: unknown) { if (value == null) return "—"; if (typeof value === "object") return JSON.stringify(value); return String(value); }
