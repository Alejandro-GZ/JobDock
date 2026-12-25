# Dashboard filters

Widgets on one dashboard share a filter context. Selecting something in a chart,
or choosing values in a **Slicer** widget, narrows the other widgets that have the
same data. Active filters are listed above the dashboard; each one can be removed
there, or all of them at once.

## Rules

The rules live in one place, `web/src/lib/dashboard-filters.ts`:

1. Values inside one filter are alternatives (OR). Different filters narrow each
   other (AND).
2. Each column, the series, the steps and the time have at most one filter. The
   last interaction replaces the previous one.
3. The chart a filter comes from highlights the selection and keeps all its data,
   so another value can still be chosen.
4. The time range preset applies first, then step and time filters.
5. Steps are one filter everywhere: a numeric table column named `step` follows the
   step filter, and a slicer over that column sets it.
6. A widget without the filtered column, series or steps keeps showing everything
   and says that the active filters do not apply to it.

A click replaces the selection, and clicking the only selected value clears it.
Ctrl, Cmd or Shift adds or removes values. Two filters always intersect: when no
row matches both, widgets are empty rather than falling back to unfiltered data.

## What can filter what

| Scope | Set from | Applies to |
| --- | --- | --- |
| Column value | Slicer over a table, text or boolean cell of a data grid, pie, donut, treemap, grouped charts | Every widget whose table has a column with that name; matrices with a row or column of that label |
| Column range | Slicer over a numeric column | The same widgets |
| Series | Chart legend, slicer over metrics or resources | Line, bar, area and stacked charts containing the series |
| Step or time | Dragging across a chart, "filter to the visible range", slicer | Charts drawn over steps or time, KPIs and gauges; steps also apply to tables with a `step` column |

KPIs and gauges are recalculated from the samples left by a step or time filter.

A matrix has labels but no column names, so values are compared with its labels:
rows first, or columns when the filtered column is a prediction. Percentages of a
confusion matrix still refer to whole rows. Values that are plain numbers only
count when the column name says it holds classes, so `fold=1` does not select the
class `1`.

Columns match by exact name, across tables. A waterfall only selects, because
removing steps would change what its total means. Projections highlight the
selected points instead of removing the rest, which keeps the shape readable.

## Slicer widget

A slicer reads one table column, or the metrics and resources chosen as its
sources. Text columns show the 100 most frequent values with their row counts and
a search box; numeric columns, steps and time show a from/to range. Its values
respond to the other filters but not to its own.

## Lifetime

Filters are for exploring and are never saved. They are ignored while the
dashboard is being edited and in template previews, and are cleared when the
attempt or the dashboard changes. Exported reports start unfiltered and support
the same interactions offline, over the rows included in the report.

## API

`GET /jobs/{id}/tables` accepts the repeatable parameters `any=column=value` and
`range=column=min,max`. Unlike `filter`, they ignore columns the table does not
have, so a dashboard can send the same filters to every table. One request takes
at most 200 conditions. `search=column=text` finds text inside a column, ignoring
case; it is what the search box of a data grid sends. Charts ask for up to 2,000
rows with `sample=true`, which returns an even sample in row order. `GET /jobs/{id}/tables/values` lists the most frequent
values of a column, or its minimum and maximum when it is numeric. Totals, sorting
and pagination are computed by the server after filtering.

## Checks

`src/lib/dashboard-filters.test.ts` covers the rules,
`src/components/dashboard-cross-filter.test.tsx` the widgets, and
`e2e/dashboard-cross-filter.spec.ts` the whole flow in a browser. Server filters
are covered by `internal/httpapi/rich_observations_test.go`.
