# React Grid Layout v2 prototype (point 34)

> Historical record. The dashboard has used React Grid Layout since point 36 and the
> prototype story was removed in point 58. See [Dashboard layout engine](dashboard-rgl-integration.md).

Point 35 update: initialization and JSON restore now use the shared
[DashboardWidget ↔ RGL adapter](dashboard-layout-adapter.md). The mapping described
below was introduced inline in point 34; its validation and trusted constraint
policy now live in the adapter rather than duplicated prototype code.

The isolated Storybook story `Evaluation/GridLayoutPrototype / EightWidgets`
evaluates React Grid Layout **2.2.4**, pinned as a development dependency. Its
styles and runtime are imported only by the story. The production dashboard,
persistence format and offline report are not migrated in this point.

## Prototype behavior

Eight synthetic DashboardWidget records initialize an explicit desktop layout
with 12 columns. Each tile has a header drag handle, southeast resize handle and
visible coordinates/dimensions. The prototype supports:

- Edit mode, initially off, gates both dragging and resizing.
- Width and height limits of 2–6 grid units on every tile. These are demonstration
  constraints, not new production widget constraints.
- Blocked collisions, or displacement with vertical compaction when blocking is off.
  Disabling collision blocking enables compaction; disabling compaction enables
  collision blocking. These coupled settings avoid the unsafe resize combination
  described below. Overlap remains disabled in the supported modes.
- Optional vertical compaction. It is off initially so the deliberate gap between
  the two desktop rows remains visible and can be compared with compaction on.
- A container-width breakpoint at 720px: 12 desktop columns and 6 mobile columns,
  with separately stored layouts. The mobile layout starts as two tiles per row.
- A versioned JSON snapshot of both layouts; serialize, editable snapshot text,
  restore and reset controls. Restore rejects malformed, duplicate, missing,
  overlapping or out-of-bounds entries without replacing the current state, and
  rebuilds the trusted prototype size constraints instead of trusting imported
  flags. Snapshot text is local component state, not a backend write.

The prototype uses the v2 Responsive component, useContainerWidth hook,
dragConfig/resizeConfig and explicit noCompactor/verticalCompactor strategies.
See the [official v2 release](https://github.com/react-grid-layout/react-grid-layout/releases/tag/2.0.0)
and the installed 2.2.4 TypeScript declarations for the version-specific API.

## DashboardWidget compatibility

For a valid, already-normalized 12-column widget, the grid-unit transformation is
direct and contains no pixel conversions:

| DashboardWidget | RGL LayoutItem | Notes |
| --- | --- | --- |
| id | i | Stable unique identity; also the React child key. |
| position.x | x | Zero-based column. Require x >= 0 and x + w <= column count. |
| position.y | y | Zero-based row. Require nonnegative integer. |
| size.columns | w | Width in columns. |
| size.rows | h | Height in rows. |
| grid_columns = 12 | Responsive cols.desktop = 12 | A layout-level setting, not an item field. |
| Policy-derived constraints | minW/maxW/minH/maxH | DashboardWidget does not currently persist these RGL fields. |
| type, sources, title, appearance and other options | No equivalent | Preserve the original widget and merge geometry back by ID. Never reconstruct a full widget from an RGL item. |

For example, `{id:"loss", position:{x:3,y:5}, size:{columns:6,rows:4}}`
corresponds to `{i:"loss",x:3,y:5,w:6,h:4}`. The reverse direction patches only
position and size on the original record. The inline seed mapping in the story
proves this shape correspondence; the reusable, validated bidirectional adapter
and its roundtrip/missing-widget tests belong to **point 35**.

### Compatibility differences that must be resolved before production

1. **Legacy grids:** restoreDashboardWidgets currently normalizes 4-column widgets
   with factor 3 and unmarked legacy widgets with factor 6, including row units.
   Feed RGL the normalized 12-column result; do not scale again. The existing
   restore/layout behavior must be audited separately for saved-layout parity.
2. **Placement:** layoutDashboardWidgets scans free slots in array order, while
   the current CSS grid renders spans and auto-placement. Stored x/y alone do
   not make the existing renderer an absolute-position engine. RGL places tiles
   explicitly and can preserve holes. Neither vertical compaction nor RGL's
   displacement policy is equivalent to the current row-first packing algorithm.
   In the evaluated version, noCompactor plus preventCollision=false allows resize
   to leave overlapping tiles: the resize path relies on compaction to resolve
   them. The prototype therefore couples those controls as above. A production
   editor that needs both free gaps and displacement needs a tested collision-only
   compactor or an equivalent explicit policy; do not enable that combination as-is.
3. **Pixels:** production currently uses a 12×12 CSS fractional grid with gap-1.
   The prototype uses 32px rows, 8px gaps and auto height. RGL item height is
   `h * rowHeight + (h - 1) * verticalMargin`; width uses the available container
   width, padding and horizontal margins. To fit a fixed height H with 12 rows,
   derive rowHeight as `(H - 2*paddingY - 11*marginY) / 12`, with appropriate
   minimum/overflow handling. Direct unit mapping does not mean pixel-identical
   rendering without matching this geometry.
4. **Constraints:** production clampColumns/clampRows allow 1–12 units. The
   prototype's 2–6 limits merely exercise RGL behavior. Point 35 must supply a
   single authoritative constraint policy and avoid persisting transient fields
   such as moved, static or per-item edit flags as widget options.
5. **Responsiveness:** today's widget schema stores a single position/size pair,
   not a breakpoint map. The prototype keeps mobile geometry separate and proves
   desktop survives a breakpoint roundtrip. A production rule for mobile layouts
   and serialization remains to be chosen in the responsive-layout work; never
   save mobile x/y/w/h into the canonical desktop widget by accident.
6. **Interaction:** current HTML drag/reorder and resize behavior, motion wrappers,
   nested chart controls, edit permissions and keyboard behavior require explicit
   integration. RGL's pointer handles alone are not a full accessible editor.
   Existing earlier/later controls or equivalent keyboard editing must remain.

## Decision and scope

The v2 API is a viable candidate for the subsequent adapter work. The structural
mapping is direct for normalized widgets, but placement, pixel sizing and
breakpoint persistence are behavior decisions, not field-renaming details.
Keep production unchanged while points 35–39 resolve those contracts. This
prototype makes the differences reviewable and does not claim a completed
production migration or saved-dashboard compatibility guarantee.

## Verification

Run from `web`:

```text
npm run typecheck-storybook
npm run build-storybook
npm run test:e2e:storybook -- --grep "evaluation-gridlayoutprototype|RGL prototype"
npm run build
```

The browser suite exercises the eight-tile story, view/edit gating, drag, min/max
resize, collision blocking and displacement, compaction, JSON restoration,
invalid input, mobile bounds and desktop restoration in light/dark themes, with
axe audits and screenshots. Production/report compilation checks isolation.

All six light/dark browser cases pass, including an explicit no-overlap assertion
after max/min resize. TypeScript and both builds pass. The report JavaScript
remains 1,941.25 kB (634.84 kB gzip); neither the RGL runtime nor its stylesheet
marker appears in the report. Tailwind's scan of story utility classes adds a
small amount of generated CSS (report CSS 83.17 kB). No production entry imports
the prototype. Placeholder content can clip at the deliberately small 2×2 test
limit; production widget-specific content constraints are not established here.
