import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { functionalUpdate, type OnChangeFn } from "@tanstack/react-table";
import { Columns3 } from "lucide-react";
import { api } from "@/api";
import { DataTable, dataTableState, type DataTableColumn, type DataTableState } from "./data-table";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuCheckboxItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { DashboardWidget } from "@/lib/dashboard-widgets";
import type { TableRow } from "@/types";

type Props = { jobID: string; attemptID: string; widget: DashboardWidget; onUpdate: (widget: DashboardWidget) => void };
export function DataGridWidget(props: Props) {
  return <Grid key={JSON.stringify([props.jobID, props.attemptID, props.widget.sources[0]?.name])} {...props}/>;
}

function Grid({ jobID, attemptID, widget, onUpdate }: Props) {
  const source = widget.sources[0], pageSize = widget.table_page_size ?? 50;
  const [local, setLocal] = useState(dataTableState);
  useEffect(() => {
    setLocal(previous => previous.pagination.pageIndex === 0 ? previous : { ...previous, pagination: { ...previous.pagination, pageIndex: 0 } });
  }, [pageSize, widget.table_sort_by, widget.table_sort_order]);
  const state: DataTableState = {
    ...local,
    pagination: { pageIndex: local.pagination.pageIndex, pageSize },
    sorting: widget.table_sort_by ? [{ id: widget.table_sort_by, desc: widget.table_sort_order === "desc" }] : [],
  };
  const query = dataGridQuery(state);
  const result = useQuery({ queryKey: ["job-table", jobID, attemptID, source?.name, query], queryFn: () => api.table(jobID, attemptID, source!.name, query), enabled: !!source, placeholderData: keepPreviousData });
  const available = result.data?.columns;
  const columns = useMemo<DataTableColumn<TableRow>[]>(() => (available ?? []).map(column => ({
    id: column.name, accessorFn: row => row.values[column.name], sortDescFirst: false,
    header: () => <>{column.name}{column.unit && <span className="font-normal text-muted-foreground"> ({column.unit})</span>}</>,
    cell: ({ getValue }) => { const text = formatCell(getValue()); return <span title={text}>{text}</span>; },
  })), [available]);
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
  if (result.isLoading) return <div role="status" aria-label="Loading table" className="h-full animate-pulse rounded-md border bg-muted/20"/>;
  if (result.isError || !result.data) return <div role="alert" className="grid h-full place-items-center rounded-md border text-xs text-destructive">Table data could not be loaded.</div>;
  return <DataTable mode="server" label={result.data.name + " data grid"} data={result.data.items} columns={columns} getRowId={row => String(row.cursor)}
    rowCount={result.data.total} state={state} onStateChange={change} loading={result.isFetching}
    virtualization={{ threshold: 100, rowSizing: "dynamic", rowHeight: widget.appearance?.density === "compact" ? 20 : widget.appearance?.density === "comfortable" ? 36 : 28, overscan: 8 }}
    presentation={{ density: widget.appearance?.density ?? "normal", striped: widget.appearance?.striped_rows ?? true }}
    renderColumnFilter={column => <Input aria-label={"Filter " + column.id} value={String(column.getFilterValue() ?? "")} onChange={event => column.setFilterValue(event.target.value)} className="mt-1 h-5 min-w-24 px-1 text-[9px]"/>}
    renderToolbar={table => <div className="flex h-8 shrink-0 items-center gap-1 border-b px-2">
      <span className="truncate text-[10px] text-muted-foreground">{result.data!.total.toLocaleString()} rows</span>
      <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="sm" className="ml-auto h-6 px-2 text-[10px]"><Columns3 className="mr-1 size-3"/>Columns</Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-64 overflow-y-auto">{table.getAllLeafColumns().map(column => <DropdownMenuCheckboxItem key={column.id} onSelect={event => event.preventDefault()} checked={column.getIsVisible()}
          onCheckedChange={checked => { if (checked || table.getVisibleLeafColumns().length > 1) column.toggleVisibility(checked === true); }}>{column.id}</DropdownMenuCheckboxItem>)}</DropdownMenuContent>
      </DropdownMenu>
    </div>}/>;
}

export function dataGridQuery(state: DataTableState) {
  const sort = state.sorting[0];
  const params = new URLSearchParams({ limit: String(state.pagination.pageSize), offset: String(state.pagination.pageIndex * state.pagination.pageSize), order: sort?.desc ? "desc" : "asc" });
  if (sort) params.set("sort", sort.id);
  for (const filter of state.columnFilters) if (filter.value !== "" && filter.value != null) params.append("filter", filter.id + "=" + String(filter.value));
  return params.toString();
}
export function formatCell(value: unknown) { if (value == null) return "—"; if (typeof value === "object") return JSON.stringify(value); return String(value); }
