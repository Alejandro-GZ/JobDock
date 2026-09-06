# Reusable data table

`web/src/components/data-table.tsx` provides the point 18 foundation using
TanStack Table 9 and JobDock's Table, Button and Skeleton primitives. It has no
API, query, router or DataGridWidget dependency. Existing tables migrate in later
backlog points; virtualization belongs to point 19.

## Columns and client data

```tsx
import { DataTable, type DataTableColumn } from "@/components/data-table";

type Result = { id: string; name: string; score: number };
const columns: DataTableColumn<Result>[] = [
  { accessorKey: "name", header: "Name", filterFn: "includesString" },
  { accessorKey: "score", header: "Score", cell: ({ getValue }) => `${getValue()}%` },
];

<DataTable label="Results" data={results} columns={columns} getRowId={row => row.id} />;
```

Pass stable, unique row IDs and memoize columns/data when deriving them in a
consumer. Column definitions accept nested headers, accessors, custom header/cell
renderers, filter functions and sort functions. `DataTableColumn<T>` binds the
v9 column type to the wrapper's selected features. See the official
[v9 migration guide](https://tanstack.com/table/latest/docs/framework/react/guide/migrating).

Client mode processes the complete dataset locally. Optional `initialState`
sets sorting, columnFilters, columnVisibility or pagination (zero-based pageIndex,
positive pageSize). Sorting/filter changes and page-size selection reset the page
to zero; shrinking local data clamps the current page to the last available page.

`renderToolbar(table)` exposes the typed table instance for consumer-specific
filters and visibility controls: call `table.getColumn(id)?.setFilterValue(value)`
or `toggleVisibility(visible)`. Hidden columns keep their filter/sort state.
The Storybook Client example demonstrates both controls. A shared application
toolbar is a separate backlog point.

## Server data

```tsx
const [state, setState] = useState(dataTableState());
// Fetch with state.sorting, state.columnFilters and state.pagination.
<DataTable mode="server" label="Results" columns={columns}
  data={response.rows} rowCount={response.total} getRowId={row => row.id}
  state={state} onStateChange={setState} loading={pending} />;
```

Import `dataTableState` from the same module. The server returns only the current
page and the total number of matching rows, before pagination. `rowCount` must
be a known nonnegative count. All four state slices are controlled together;
`onStateChange` accepts a React-compatible updater, so filter/sort changes and
page resets are atomic. Supplied rows retain their order and membership: the
wrapper does not sort, filter or paginate a server response again.

The consumer owns query keys, debouncing, request cancellation, stale-response
handling and errors. It must reconcile an out-of-range server page after deletion
or a changed total. Do not remount the wrapper on each request. The Server story
simulates this contract with local processing outside the wrapper.

## Rendering and accessibility

`label` names the table and section. Sort headers are native buttons with
`aria-sort`; pagination has labelled page-size selection and a page status.
Loading sets `aria-busy`, replaces rows with an announced skeleton and disables
sort/pagination controls. Consumer toolbar controls own their pending behavior.
`loadingState` can replace the skeleton; custom content should retain an
accessible loading announcement. `emptyState` replaces the default empty text.
Both states span the visible columns; hiding every column displays an explicit
message. The table scrolls horizontally within its border and its footer wraps.

Verification covers client/server state transitions, numeric sorting, custom
cells, page clamping, loading, empty/hidden columns and grouped headers. Storybook
browser checks audit all six variants in light/dark themes and exercise filtering,
sorting, pagination and visibility at mobile width.
