# shadcn/ui Blocks audit

Which [shadcn/ui Blocks](https://ui.shadcn.com/blocks) are worth reusing in JobDock.
Blocks are copied code, not a dependency: taking one means maintaining it. Check
this table before designing a new layout, and add a row when a new kind of block
is considered.

| Block | JobDock surface | Verdict | Reason |
| --- | --- | --- | --- |
| Sidebar, collapsible to icons (`sidebar-07`) | App shell | Reusable with changes | Its behavior was taken: icon rail, mobile sheet, account menu in the footer. The code was not: it brings a provider, a cookie and about 20 parts for navigation with one level, and expands on click where ours expands on hover and focus. |
| Sidebar with submenus or inset (`sidebar-02` to `sidebar-05`, `sidebar-08`) | App shell | Discard | There is no second navigation level. |
| Sidebar in a dialog (`sidebar-13`) | Settings | Reusable with changes | Fits if settings ever need several sections. There is no such screen today. |
| Login, centered card (`login-01`, `login-03`) | Login, first setup | Reusable | Same structure as the current page: card, two fields, one action. Social login and sign-up links do not apply. |
| Login with an image (`login-02`, `login-04`) | Login | Discard | Adds a download to the first page without helping anyone sign in. |
| Dashboard with cards, chart and table (`dashboard-01`) | Overview | Discard | Overview is a live map of the hardware. Generic cards would show less in the same space. Its table is built on TanStack Table, as ours already is. |
| Data table example | Jobs, builds, data grid | Reusable with changes | Covered by `DataTable`, which adds server pagination, virtual rows and loading states. |
| Command menu (`Command`, `CommandDialog`) | Command palette | Reusable | Used in `ui/command.tsx`. |
| Form and field examples | New job, new build, users | Reusable | Used through `ui/form.tsx` and `ui/field.tsx`. |
| Chart blocks (area, bar, line) | Simple charts | Reusable with changes | `ui/chart.tsx` is used by `simple-charts.tsx`. Dashboard widgets need shared zoom, crosshair and filters that these do not have. |
| Calendar and date range blocks | Audit dates | Discard | Native date inputs already work with the keyboard and on phones. |

## Conclusions

- The primitives (`ui/`) come from shadcn; page layouts are ours.
- Shared layout pieces already exist: `AppShell`, `PageHeader`, `EmptyState`,
  `AsyncState`, `StatusBadge` and the skeletons. Use them before looking at a block.
- Nothing here justifies replacing a screen that works.
