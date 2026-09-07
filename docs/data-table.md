# Reusable data table

`web/src/components/data-table.tsx` provides the point 18 foundation using
TanStack Table 9 and JobDock's Table, Button and Skeleton primitives. It has no
API, query or router dependency. DataGridWidget adopts this foundation in point 20;
see [DataGrid migration](data-grid-migration.md) for its server adapter and compact
presentation. Point 19 adds the optional virtual row renderer described below.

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

## Virtual rows (point 19)

Pass `virtualization={{}}` to opt into a scroll viewport with a sticky header.
Defaults: 480px maximum height, a threshold of 100 current-page rows, dynamic
measurement with a 44px estimate, and eight overscan rows on either side.
Below the threshold, ordinary rows render in the same scroll container. Omitting
the option preserves the original table behavior.

```tsx
<DataTable label="Results" data={results} columns={columns} getRowId={row => row.id}
  initialState={{ pagination: { pageIndex: 0, pageSize: 5000 } }}
  virtualization={{ threshold: 100, height: 480, rowSizing: "dynamic",
    rowHeight: 64, overscan: 8 }} />;
```

Use positive pixel sizes and threshold, and a nonnegative integer overscan.
`rowSizing: "fixed"` uses `rowHeight` as the exact row size and clips overflowing
cell content; use dynamic sizing when full wrapped content must remain visible.
Virtual tables use fixed table layout to keep column widths stable while scrolling.
Native table rows and spacer rows preserve header/cell alignment. Spacers are
hidden from assistive technology; row count and row indices describe the current
page. The labelled scroll region is keyboard focusable.

The renderer uses TanStack Virtual's
[measurement and scroll APIs](https://tanstack.com/virtual/latest/docs/api/virtualizer).
Resize observers update the viewport and header offset; width changes invalidate
cached row measurements. Filtering, sorting, page changes and column visibility
changes reset the virtual scroll position. Native scroll anchoring is disabled so
it does not compete with the virtualizer. Virtualization processes only supplied
page rows; it does not fetch additional server pages or replace pagination.

The VirtualFixed and VirtualDynamic stories contain 5,000 rows. Browser tests in
both themes check bounded DOM counts (under 60 mounted rows), twenty scroll jumps,
last-row access, keyboard scroll, sticky headers, mobile width and viewport-height
changes, contiguous rows and the transition back to ordinary rendering after a
filter. Scroll timing is attached as a diagnostic, not a hardware-dependent CI
threshold. VirtualSmall exercises the ordinary path below 100 rows. These checks
establish bounded rendering; they are not a cross-device frame-rate guarantee.
