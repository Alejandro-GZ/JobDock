# DataGrid virtualization (point 21)

DataGridWidget enables the existing TanStack Virtual body when the current
server response contains at least 100 rows. Smaller pages retain ordinary table
rows. The default page size remains 50; configured larger pages (up to 500) can
benefit without fetching extra pages or changing the API contract.

The viewport fills the available widget body height, leaving the toolbar and
pagination visible. Only rows are virtualized: every visible column is rendered.
Virtual pages use a stable 160px width per column with a minimum table width of
100% of the viewport, so changing visible rows does not shift column widths and
narrow widgets retain horizontal scrolling. The shared sticky header contains
the same sort buttons. Point 22 moves filter inputs into the
[shared toolbar](data-grid-toolbar.md).

Rows use dynamic measurement and eight overscan rows per side. Initial height
estimates follow density: compact 20px, normal 28px, comfortable 36px. The virtual
renderer receives the same padding, truncation, borders and alternate background
as ordinary rows. Stripe parity follows the row's index in the page, not its
position in the mounted subset. Full formatted values remain in cell titles.

Filtering or loading can move a table below the threshold; returning to a large
response remounts the virtual body at the start. Page/sort/column changes retain
the shared reset behavior. The labelled scroll region supports keyboard scrolling,
and the Radix column menu retains focus restoration. There is no horizontal
virtualization or `contentVisibility: auto` in the table rendering path.

## Verification

The VirtualPage, VirtualCompact and VirtualComfortable stories return 500 rows
per API page from a 5,000-row source. Light/dark browser checks verify fewer than
60 mounted rows, exact density heights, stripes, horizontal keyboard scrolling,
access to the final row, sticky headers, server pagination, filtering below the
threshold, column selection and sort. Axe audits the resulting mobile views.
Shared table and previous DataGrid browser cases cover regression behavior.

The offline report includes a 400-row table, verifies bounded DOM rendering and
access to its last row with network access blocked. Production/report builds,
Storybook types/build and the six existing table unit checks also pass.
