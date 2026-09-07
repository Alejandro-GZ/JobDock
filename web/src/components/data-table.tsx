import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  useTable, tableFeatures, columnFilteringFeature, columnVisibilityFeature, rowSortingFeature, rowPaginationFeature,
  createFilteredRowModel, createSortedRowModel, createPaginatedRowModel, filterFns, sortFns, flexRender, functionalUpdate,
  type RowData, type ColumnDef, type ColumnFiltersState, type PaginationState, type SortingState, type ColumnVisibilityState, type OnChangeFn, type Updater, type Table as TableInstance,
} from "@tanstack/react-table";
import { VirtualTableBody, type TableVirtualization } from "./virtual-table-body";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const dataTableFeatures = tableFeatures({
  columnFilteringFeature, columnVisibilityFeature, rowSortingFeature, rowPaginationFeature,
  filteredRowModel: createFilteredRowModel(), sortedRowModel: createSortedRowModel(), paginatedRowModel: createPaginatedRowModel(), filterFns, sortFns,
});
export type DataTableColumn<T extends RowData> = ColumnDef<typeof dataTableFeatures, T>;
export type DataTableInstance<T extends RowData> = TableInstance<typeof dataTableFeatures, T>;
export type DataTableState = { sorting: SortingState; columnFilters: ColumnFiltersState; columnVisibility: ColumnVisibilityState; pagination: PaginationState };
export function dataTableState(overrides: Partial<DataTableState> = {}): DataTableState {
  return { sorting: [], columnFilters: [], columnVisibility: {}, pagination: { pageIndex: 0, pageSize: 10 }, ...overrides };
}
type CommonProps<T extends RowData> = {
  data: T[]; columns: DataTableColumn<T>[]; label: string; getRowId: (row: T) => string;
  virtualization?: TableVirtualization;
  loading?: boolean; emptyState?: ReactNode; loadingState?: ReactNode;
  renderToolbar?: (table: DataTableInstance<T>) => ReactNode;
};
export type DataTableProps<T extends RowData> = CommonProps<T> & (
  | { mode?: "client"; initialState?: Partial<DataTableState> }
  | { mode: "server"; state: DataTableState; onStateChange: OnChangeFn<DataTableState>; rowCount: number }
);

/** Headless data contract: server consumers own fetching, cancellation and errors. */
export function DataTable<T extends RowData>(props: DataTableProps<T>) {
  const { data, columns, label, getRowId, loading = false, renderToolbar } = props;
  const [local, setLocal] = useState(() => dataTableState(props.mode === "server" ? undefined : props.initialState));
  const state = props.mode === "server" ? props.state : local;
  const change = props.mode === "server" ? props.onStateChange : setLocal;
  const update = <K extends keyof DataTableState>(key: K, updater: Updater<DataTableState[K]>, resetPage = false) => change(previous => ({
    ...previous, [key]: functionalUpdate(updater, previous[key]),
    ...(resetPage ? { pagination: { ...previous.pagination, pageIndex: 0 } } : {}),
  }));
  const table = useTable({
    features: dataTableFeatures, data, columns, getRowId, state, autoResetPageIndex: false,
    manualFiltering: props.mode === "server", manualSorting: props.mode === "server", manualPagination: props.mode === "server",
    rowCount: props.mode === "server" ? props.rowCount : undefined,
    onSortingChange: updater => update("sorting", updater, true),
    onColumnFiltersChange: updater => update("columnFilters", updater, true),
    onColumnVisibilityChange: updater => update("columnVisibility", updater),
    onPaginationChange: updater => update("pagination", updater),
  });
  const pageCount = Math.max(1, table.getPageCount());
  // Local deletion/filtering cannot leave the user stranded beyond the last page.
  useEffect(() => {
    if (props.mode !== "server" && state.pagination.pageIndex >= pageCount) setLocal(previous => ({ ...previous, pagination: { ...previous.pagination, pageIndex: pageCount - 1 } }));
  }, [props.mode, state.pagination.pageIndex, pageCount]);
  const visible = table.getVisibleLeafColumns().length, rows = table.getRowModel().rows;
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtual = !!props.virtualization && !loading && visible > 0 && rows.length >= (props.virtualization.threshold ?? 100);
  return <section aria-label={label} aria-busy={loading} className="space-y-3">
    {renderToolbar?.(table)}
    <div className="overflow-hidden rounded-md border"><Table aria-label={label} className={virtual ? "table-fixed" : undefined} aria-rowcount={virtual ? rows.length + table.getHeaderGroups().length : undefined} containerProps={props.virtualization ? { ref: scrollRef, style: { maxHeight: props.virtualization.height ?? 480, overflowAnchor: "none" }, tabIndex: 0, role: "region", "aria-label": `${label} scroll area` } : undefined}>
      <TableHeader className={props.virtualization ? "sticky top-0 z-10 border-b bg-background" : "border-b"}>{table.getHeaderGroups().map(group => <TableRow key={group.id}>{group.headers.map(header => <TableHead key={header.id} colSpan={header.colSpan} rowSpan={header.rowSpan} scope={header.colSpan > 1 ? "colgroup" : "col"} aria-sort={header.column.getIsSorted() === "asc" ? "ascending" : header.column.getIsSorted() === "desc" ? "descending" : undefined}>
        {header.isPlaceholder ? null : header.column.getCanSort() ? <button type="button" disabled={loading} className="inline-flex items-center gap-2 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-ring" onClick={header.column.getToggleSortingHandler()}>{flexRender(header.column.columnDef.header, header.getContext())}<span aria-hidden>{header.column.getIsSorted() === "asc" ? "↑" : header.column.getIsSorted() === "desc" ? "↓" : "↕"}</span></button> : flexRender(header.column.columnDef.header, header.getContext())}
      </TableHead>)}</TableRow>)}</TableHeader>
      {virtual ? <VirtualTableBody rows={rows} columns={visible} headerRows={table.getHeaderGroups().length} scrollRef={scrollRef} options={props.virtualization!}/> : <TableBody>{loading ? <TableRow><TableCell colSpan={Math.max(1, visible)}>{props.loadingState ?? <div role="status" className="space-y-3 py-3"><span className="sr-only">Loading rows</span>{Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-5 w-full motion-reduce:animate-none"/>)}</div>}</TableCell></TableRow> : !visible ? <TableRow><TableCell>No visible columns.</TableCell></TableRow> : rows.length ? rows.map(row => <TableRow key={row.id}>{row.getVisibleCells().map(cell => <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>)}</TableRow>) : <TableRow><TableCell colSpan={visible}><div role="status" className="py-8 text-center text-muted-foreground">{props.emptyState ?? "No matching rows."}</div></TableCell></TableRow>}</TableBody>}
    </Table></div>
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <label className="flex items-center gap-2">Rows per page<select aria-label={`${label} rows per page`} disabled={loading} className="h-9 rounded-md border bg-background px-2" value={state.pagination.pageSize} onChange={event => change(previous => ({ ...previous, pagination: { pageIndex: 0, pageSize: Number(event.target.value) } }))}>{[...new Set([10, 25, 50, state.pagination.pageSize])].sort((a,b)=>a-b).map(size => <option key={size} value={size}>{size}</option>)}</select></label>
      <span role="status">Page {state.pagination.pageIndex + 1} of {pageCount}</span>
      <div className="flex gap-2"><Button type="button" variant="outline" disabled={loading || !table.getCanPreviousPage()} onClick={() => table.previousPage()}>Previous</Button><Button type="button" variant="outline" disabled={loading || !table.getCanNextPage()} onClick={() => table.nextPage()}>Next</Button></div>
    </div>
  </section>;
}
