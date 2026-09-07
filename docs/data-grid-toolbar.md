# DataGrid toolbar (point 22)

`DataGridToolbar<T>` is a reusable presentation component receiving a typed
DataTable instance, row count, pending status, density and density/reset callbacks.
It uses JobDock's shadcn Button, Input, Badge, Select and DropdownMenu components.
It does not fetch data or depend on a particular backend or widget schema.

DataGridWidget supplies its existing server table state. Search selects one
column and edits that column's filter: the current API supports repeated
`filter=column=value` predicates, not a global OR search. Search therefore runs
across the server dataset rather than just the downloaded page. Changing the
search column keeps existing filters; multiple column predicates remain combined
by the server. Search and the advanced inputs display the same filter values.

The toolbar includes:

- Search-column selection and a search input naming the selected column.
- A Filters button showing the number of active column predicates. Its expandable
  panel contains all columns, including hidden columns, with labelled inputs.
- Clear filters, which removes every predicate and returns to page one while
  preserving column visibility, sort order, page size and density.
- Column visibility with the existing last-visible-column guard and keyboard
  behavior. A hidden column can still have an active filter; the panel labels it.
- Compact, normal and comfortable density, persisted through `onUpdate`.
- A matching-row count, replaced with an updating status while fetching.
- Reset view, which clears filters/sorting, shows every column, returns to page
  one and selects normal density. It preserves source, page size, stripes and
  other appearance settings. Persisted settings update in one `onUpdate` call.

Filtering/visibility/density controls now live together above the table. Headers
retain sorting and units, and the footer retains pagination. The toolbar wraps
on narrow widgets and the expanded filter panel has bounded scrolling. Filters
remain editable during requests, allowing a newer query to supersede an older one.

## Verification

Browser interactions cover server search, the active count, clearing hidden
filters, sort/page/density changes, resetting all relevant state and keyboard
selection/focus. Axe checks include the open density listbox and mobile toolbar.
Existing DataGrid, virtual-row, column-menu and shared-table browser scenarios
exercise regressions in both themes. The six table unit checks and the offline
report's pagination, filtering and virtualized rows also pass, along with
production/report and Storybook builds and TypeScript checks.
