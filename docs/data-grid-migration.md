# DataGridWidget migration (point 20)

DataGridWidget keeps the same `jobID`, `attemptID`, `widget`, and `onUpdate`
props and the existing `api.table` endpoint. It now renders the shared DataTable
in controlled server mode. Column accessors read `row.values[column.name]` and
cursor values provide row identities. TanStack manages sorting, column filters,
visibility and pagination; the widget translates that state to the API contract.

## Contract and persistence

- Pagination maps to `limit` and `offset`; the response total drives navigation.
- Single-column sorting maps to `sort` and `order`. The ascending/descending
  toggle persists `table_sort_by` and `table_sort_order` through `onUpdate`.
- Filters map to repeated, URL-encoded `filter=column=value` parameters.
- Visibility persists `table_columns` through `onUpdate`. The selector uses
  TanStack's column visibility methods and keeps at least one column visible.
  An absent/empty selection means all columns. If every saved name disappears
  from the returned schema, all available columns are shown so the table recovers.
- `table_page_size` remains configured by the widget. The shared compact footer
  owns Previous/Next navigation and does not introduce a second page-size setting.

Filters and pagination are transient table state. A different job, attempt or
source remounts the query state. Sort/filter changes reset to the first page;
external page-size/sort changes also reset pagination. A reduced server total
clamps an out-of-range page. Query keys include the entire encoded request, so
late responses cannot overwrite another request's results. During refetch the
schema remains available to keep filter inputs mounted; a busy body replaces the
old rows and navigation/sort controls are disabled. Initial loading and errors
retain their existing dedicated states.

## Presentation

DataTable gains a compact `presentation` option and a `renderColumnFilter` slot.
Point 22 moves DataGrid's filters and view controls into the shared
[advanced toolbar](data-grid-toolbar.md); the header slot remains available to
other consumers.
The widget supplies units in headers, null/undefined as an em dash, objects as
JSON, and string formatting for other values. Cell titles retain the full value.
Compact, normal and comfortable padding and optional alternate row backgrounds
are preserved. The column selector retains its Radix keyboard/focus behavior.
Sorting is exposed through `aria-sort`, and the table scroll area is labelled and
keyboard focusable. Point 21 enables [row virtualization](data-grid-virtualization.md)
for responses containing at least 100 rows.

## Verification and bundle impact

Six unit checks cover the shared table and migration, including query encoding,
zero/false/object/null formatting, units, server pagination and persisted sorting.
The 66 selected Storybook browser checks cover both themes, all DataGrid variants,
shared table/virtualization regressions, actual request parameters, column
selection and axe accessibility. The offline report test includes a table with
pagination and filtering while network requests are blocked.

The production/report and Storybook builds and TypeScript checks pass. The shared
table is now reachable from production: the standalone report JavaScript grows
from approximately 709 kB (223 kB gzip) to 794 kB (249 kB gzip). This includes the
table foundation and its virtual renderer dependency; it is the cost of using
the shared component in the exported report, not an added network requirement.
