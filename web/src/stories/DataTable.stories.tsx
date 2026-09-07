import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { DataTable, dataTableState, type DataTableColumn, type DataTableInstance } from "@/components/data-table";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

type RecordRow = { id: string; name: string; score: number };
const rows: RecordRow[] = Array.from({ length: 27 }, (_, i) => ({ id: `record-${i}`, name: `Experiment ${String(i + 1).padStart(2, "0")}`, score: (i * 17) % 100 }));
const columns: DataTableColumn<RecordRow>[] = [
  { accessorKey: "name", header: "Name", filterFn: "includesString", sortDescFirst: false },
  { accessorKey: "score", header: "Score", cell: ({ getValue }) => <Badge variant="secondary">{String(getValue())}%</Badge> },
];
const toolbar = (table: DataTableInstance<RecordRow>) => <div className="flex flex-wrap items-center gap-3">
  <Input className="max-w-xs" aria-label="Filter name" placeholder="Filter name…" value={String(table.getColumn("name")?.getFilterValue() ?? "")} onChange={event => table.getColumn("name")?.setFilterValue(event.target.value)}/>
  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={table.getColumn("score")?.getIsVisible() ?? true} onChange={event => table.getColumn("score")?.toggleVisibility(event.target.checked)}/>Show score</label>
</div>;
const meta = { title: "Tables/DataTable", component: DataTable<RecordRow>, args: { data: rows, columns, label: "Experiments", getRowId: (row: RecordRow) => row.id, renderToolbar: toolbar } } satisfies Meta<typeof DataTable<RecordRow>>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Client: Story = {};
export const Empty: Story = { args: { data: [] } };
export const Loading: Story = { args: { data: [], loading: true } };
export const HiddenColumns: Story = { args: { initialState: { columnVisibility: { score: false } } } };
export const GroupedHeaders: Story = { args: { columns: [{ header: "Results", columns }] } };
function ServerExample() {
  const [state, setState] = useState(dataTableState());
  // Simulates a server response; processing deliberately lives outside DataTable.
  const filter = String(state.columnFilters.find(filter => filter.id === "name")?.value ?? "").toLowerCase();
  const filtered = rows.filter(row => row.name.toLowerCase().includes(filter));
  const sort = state.sorting[0];
  if (sort) filtered.sort((a,b) => (sort.id === "score" ? a.score - b.score : a.name.localeCompare(b.name)) * (sort.desc ? -1 : 1));
  const start = state.pagination.pageIndex * state.pagination.pageSize;
  return <DataTable mode="server" label="Server experiments" data={filtered.slice(start, start + state.pagination.pageSize)} columns={columns} getRowId={row => row.id} rowCount={filtered.length} state={state} onStateChange={setState} renderToolbar={toolbar}/>;
}
export const Server: Story = { render: () => <ServerExample/> };

const largeRows = Array.from({ length: 5000 }, (_, i) => ({ id: `large-${i}`, name: `Record ${String(i + 1).padStart(4, "0")}`, score: i }));
export const VirtualFixed: Story = { args: { data: largeRows, initialState: { pagination: { pageIndex: 0, pageSize: 5000 } }, virtualization: { rowSizing: "fixed", rowHeight: 44, overscan: 5 } } };
export const VirtualDynamic: Story = { args: { ...VirtualFixed.args, virtualization: { rowSizing: "dynamic", rowHeight: 70 }, columns: [
  columns[0], { accessorKey: "score", header: "Details", cell: ({ getValue }) => <span>{"Variable length content for measuring wrapped rows. ".repeat(Number(getValue()) % 5 + 1)}</span> },
], renderToolbar: undefined } };
export const VirtualSmall: Story = { args: { virtualization: {}, initialState: { pagination: { pageIndex: 0, pageSize: 50 } } } };
