import { useLayoutEffect, useState, type RefObject } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { flexRender, type RowData } from "@tanstack/react-table";
import type { DataTableInstance } from "./data-table";
import { TableBody, TableCell, TableRow } from "./ui/table";

export type TableVirtualization = {
  /** Virtualize the current row model at this count. Default: 100. */
  threshold?: number;
  /** Scroll viewport height in pixels. Default: 480. */
  height?: number;
  /** Estimated dynamic height, or exact fixed height. Default: 44. */
  rowHeight?: number;
  /** Default: dynamic. Fixed mode clips overflowing cell content. */
  rowSizing?: "dynamic" | "fixed";
  /** Extra rows on either side of the viewport. Default: 8. */
  overscan?: number;
};

export function VirtualTableBody<T extends RowData>({ rows, columns, headerRows, scrollRef, options, cellClassName, striped }: {
  rows: ReturnType<DataTableInstance<T>["getRowModel"]>["rows"];
  columns: number; headerRows: number; scrollRef: RefObject<HTMLDivElement | null>; options: TableVirtualization;
  cellClassName?: string; striped?: boolean;
}) {
  const [margin, setMargin] = useState(0);
  const dynamic = options.rowSizing !== "fixed", height = options.rowHeight ?? 44;
  const virtualizer = useVirtualizer<HTMLDivElement, HTMLTableRowElement>({
    count: rows.length, getScrollElement: () => scrollRef.current,
    estimateSize: () => height, getItemKey: index => rows[index].id,
    overscan: options.overscan ?? 8, scrollMargin: margin,
  });
  useLayoutEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const header = container.querySelector("thead");
    let width = -1;
    const observer = new ResizeObserver(() => {
      setMargin(header?.getBoundingClientRect().height ?? 0);
      if (container.clientWidth !== width) {
        width = container.clientWidth;
        virtualizer.measure();
      }
    });
    observer.observe(container);
    if (header) observer.observe(header);
    return () => observer.disconnect();
  }, [scrollRef, virtualizer]);
  useLayoutEffect(() => {
    // A new page/filter/order starts at its first row, even at equal row counts.
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    virtualizer.measure();
  }, [rows, columns, height, dynamic, scrollRef, virtualizer]);
  const items = virtualizer.getVirtualItems();
  const top = items.length ? Math.max(0, items[0].start - margin) : 0;
  const bottom = items.length ? Math.max(0, virtualizer.getTotalSize() - (items[items.length - 1].end - margin)) : virtualizer.getTotalSize();
  const spacer = (size: number) => size > 0 ? <tr aria-hidden="true"><td colSpan={columns} style={{ height: size, padding: 0, border: 0 }}/></tr> : null;
  return <TableBody data-virtualized="true">
    {spacer(top)}
    {items.map(item => {
      const row = rows[item.index];
      return <TableRow key={row.id} className={striped && item.index % 2 === 1 ? "bg-muted/25" : undefined} data-index={item.index} ref={dynamic ? virtualizer.measureElement : undefined} aria-rowindex={headerRows + item.index + 1}>
        {row.getVisibleCells().map(cell => <TableCell key={cell.id} className={cellClassName} style={dynamic ? (cellClassName ? undefined : { overflowWrap: "anywhere" }) : { padding: 0 }}>
          {dynamic ? flexRender(cell.column.columnDef.cell, cell.getContext()) : <div className="overflow-hidden px-3 py-2.5" style={{ height: height - 1 }}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</div>}
        </TableCell>)}
      </TableRow>;
    })}
    {spacer(bottom)}
  </TableBody>;
}
