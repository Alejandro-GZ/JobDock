import { useState } from "react";
import type { RowData } from "@tanstack/react-table";
import type { DataTableInstance } from "./data-table";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Badge } from "./ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuCheckboxItem, DropdownMenuTrigger } from "./ui/dropdown-menu";

type Density = "compact" | "normal" | "comfortable";
export function DataGridToolbar<T extends RowData>({ table, rowCount, pending, density, onDensityChange, onReset }: {
  table: DataTableInstance<T>; rowCount: number; pending: boolean; density: Density;
  onDensityChange: (value: Density) => void; onReset: () => void;
}) {
  const columns = table.getAllLeafColumns();
  const [searchColumn, setSearchColumn] = useState(columns[0]?.id ?? "");
  const [expanded, setExpanded] = useState(false);
  const column = columns.find(column => column.id === searchColumn) ?? columns[0];
  const filters = columns.filter(column => column.getIsFiltered());
  return <div aria-label="Table controls" className="shrink-0 space-y-2 border-b p-2">
    <div className="flex flex-wrap items-center gap-2">
      <Select value={column?.id} onValueChange={setSearchColumn} disabled={!columns.length}>
        <SelectTrigger aria-label="Search column" className="h-7 w-32 text-xs"><SelectValue placeholder="Column"/></SelectTrigger>
        <SelectContent>{columns.map(item => <SelectItem key={item.id} value={item.id}>{item.id}</SelectItem>)}</SelectContent>
      </Select>
      <Input type="search" aria-label="Search selected column" placeholder={column ? `Search ${column.id}…` : "Search…"} className="h-7 min-w-28 flex-1 text-xs" disabled={!column}
        value={String(column?.getFilterValue() ?? "")} onChange={event => column?.setFilterValue(event.target.value)}/>
      <span role="status" className="text-xs text-muted-foreground">{pending ? "Updating rows…" : `${rowCount.toLocaleString()} rows`}</span>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" size="sm" className="h-7 text-xs" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>Filters <Badge variant="secondary">{filters.length}</Badge></Button>
      <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" disabled={!filters.length} onClick={() => table.setColumnFilters([])}>Clear filters</Button>
      <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline" size="sm" className="h-7 text-xs">Columns</Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-64 overflow-y-auto">{columns.map(item => <DropdownMenuCheckboxItem key={item.id} onSelect={event => event.preventDefault()} checked={item.getIsVisible()}
          onCheckedChange={checked => { if (checked || table.getVisibleLeafColumns().length > 1) item.toggleVisibility(checked === true); }}>{item.id}</DropdownMenuCheckboxItem>)}</DropdownMenuContent>
      </DropdownMenu>
      <Select value={density} onValueChange={value => onDensityChange(value as Density)}>
        <SelectTrigger aria-label="Density" className="h-7 w-32 text-xs"><SelectValue/></SelectTrigger>
        <SelectContent><SelectItem value="compact">Compact</SelectItem><SelectItem value="normal">Normal</SelectItem><SelectItem value="comfortable">Comfortable</SelectItem></SelectContent>
      </Select>
      <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => { onReset(); setSearchColumn(columns[0]?.id ?? ""); }}>Reset view</Button>
    </div>
    {expanded && <div role="group" aria-label="Column filters" className="flex max-h-28 flex-wrap gap-2 overflow-auto p-1">{columns.map(item => <label key={item.id} className="min-w-28 flex-1 text-xs">{item.id}{!item.getIsVisible() && " (hidden)"}
      <Input aria-label={`Filter ${item.id}`} className="mt-1 h-7 text-xs" value={String(item.getFilterValue() ?? "")} onChange={event => item.setFilterValue(event.target.value)}/>
    </label>)}</div>}
    {!!filters.length && <span className="sr-only" role="status">{filters.length} active filters</span>}
  </div>;
}
