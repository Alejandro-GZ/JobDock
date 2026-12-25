# Frontend architecture

The web interface in `web/` is a React single-page application. It is built with
Vite, embedded in the server binary and talks only to the JobDock API. This page
says which tool to use for each problem. Links lead to the details.

## What to use

| Problem | Tool | Where |
| --- | --- | --- |
| Pages and URLs | React Router. Filters worth sharing go in the query string. | `App.tsx`, `lib/navigation.ts` |
| Server data | TanStack Query. Never copy it to local state. | `api.ts`, `views/` |
| Live data | SSE, merged into the Query cache | `lib/series.ts`, `lib/live-logs.ts` |
| State of one screen | React state. There is no global store. | |
| Buttons, menus, dialogs | shadcn/ui on Radix | `components/ui/` |
| Command palette | cmdk, through `ui/command.tsx` | [Below](#shared-components) |
| Forms with validation | React Hook Form with a Zod schema | [Forms](forms.md) |
| Tables | TanStack Table, through `DataTable` | [Data table](data-table.md) |
| More than about 100 rows | TanStack Virtual, through `VirtualTableBody` | [Virtual rows](data-grid-virtualization.md) |
| Position and size of widgets | React Grid Layout | [Layout engine](dashboard-rgl-integration.md) |
| Dragging anything into a dashboard | dnd-kit | `components/dashboard-dnd.tsx` |
| Enter, exit and layout animation | Motion. Prefer CSS for hover and color. | [Motion](motion.md) |
| Small standard charts | Recharts, through `simple-charts.tsx` | [Simple charts](recharts.md) |
| Dense or statistical charts | ECharts, through `EChart` | [ECharts](echarts.md) |
| Time series on dashboards | `ObservationPlot` (SVG) | [Chart architecture](chart-architecture.md) |
| ML charts no library draws well | Own SVG, by documented exception | [Custom ML widgets](custom-ml-widgets.md) |
| Hardware map | React Flow | `components/resource-topology.tsx` |
| Developing a component alone | Storybook | [Storybook](storybook.md) |

React Grid Layout and dnd-kit do not overlap: the first moves and resizes widgets
already on the grid, the second brings in widgets, colors and palettes from the
panels.

## Folders

- `views/`: one file per page. Reads data and composes components.
- `components/`: used by several views, plus the dashboard and its widgets.
- `components/ui/`: primitives without JobDock knowledge.
- `lib/`: logic without React where possible. This is where most unit tests are.
- `lib/forms/`: schemas, defaults and conversion to API requests.
- `report-runtime.tsx`: entry point of [offline reports](offline-dashboard-reports.md).
  It reuses the dashboard, so a widget must not assume that a server is there.

## Shared components

- `AsyncState`: skeleton, error with retry, empty, or data. After a failed refresh
  it keeps the data and marks it as old. `TableState` does the same as table rows.
- `EmptyState`: why there is nothing and what to do about it.
- `skeletons.tsx`: loading shapes that match what will appear.
- `PageHeader`: title, parent link, badges and actions of detail pages. Lists have
  no title on purpose, because the navigation already says where you are.
- `StatusBadge` and `statusVisual`: the only table from status to color and icon.
- `usePageCommands`: adds the actions of a page to the command palette.
- `ErrorBoundary`: one per page and per widget, so a failure stays contained.

## Rules worth knowing

- **One source of truth.** A form field lives in React Hook Form or in React state,
  never in both. Login, users, new build and new job use React Hook Form. The short
  dialogs for tokens, secrets and nodes, and the first setup, use local state.
- **Dashboards** are saved as a list of widgets in a 12-column grid, with at most 64
  widgets. The server applies the same limit.
- **Filters** between widgets follow [one set of rules](dashboard-filters.md).
- **Motion** follows the system setting: with reduced motion, animations and
  transitions stop everywhere.
- **Keyboard**: see the [audit](keyboard-audit.md). New controls need a Tab stop, a
  visible focus and a name.
- **New layouts**: check the [Blocks audit](shadcn-blocks-audit.md) first.

## Size

Pages, chart engines and the dashboard editor load on demand. ECharts is imported
only from `lib/charts/echarts.ts`, which registers the parts in use; importing
`echarts` elsewhere brings back the whole library.

```sh
npm run bundle              # sizes by area, compared with bundle-budget.json
npm run bundle -- --strict  # fails when an area is over its budget
npm run bundle -- --update  # rewrites the budget from the current sizes
```

The treemap is written to `web/bundle-analysis/`. CI prints a warning when an area
grows past its budget and does not fail.

## Performance

`npm run test:perf` opens dashboards with 20, 40 and 64 widgets in Chromium and
measures first render, dragging, resizing, applying a template, long tasks and
memory. It fails when a limit is exceeded. Reference results on a development PC:

| Widgets | Render | Drag, p95 frame | Resize, p95 frame | Longest task | Apply template | Memory |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 20 | 825 ms | 25 ms | 24 ms | none | 302 ms | 15 MB |
| 40 | 887 ms | 35 ms | 38 ms | 76 ms | 441 ms | 21 MB |
| 64 | 998 ms | 27 ms | 56 ms | 119 ms | 745 ms | 26 MB |

There is no measurement from before the current grid and chart engines. Dashboards
of 100 widgets are not measured because both the editor and the server stop at 64.

## Checks

| Command | What it covers |
| --- | --- |
| `npm run lint` | Types |
| `npx vitest run` | Logic and components |
| `npm run test:e2e:routes` | Whole flows in a browser. Uses `dist/`, so build first |
| `npm run test:e2e:storybook` | Every story in light and dark, with accessibility checks. Run `npm run build-storybook` first |
| `npm run test:e2e:ui` | Screenshots of the main pages |
| `npm run test:e2e:report` | The offline report |
| `npm run test:perf` | Large dashboards. Run it on an idle machine |

CI runs all of them except `test:perf`, in parallel jobs, with Storybook split in two.
Browser tests run in light. Add `{ tag: "@dark" }` to a test only when dark can change
its result, which means contrast: every story, every overlay and one variant of each
flow with an accessibility check already have it. CI records a trace on the second
attempt of a failed test; a test that then passes still fails the run.
