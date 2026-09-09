# DashboardWidget ↔ RGL adapter (point 35)

[dashboard-layout.ts](../web/src/lib/dashboard-layout.ts) provides two pure functions:

```ts
dashboardWidgetsToLayout(widgets, options?)
layoutToDashboardWidgets(layout, widgets, options?)
```

The module imports RGL types only; it has no React, engine runtime, DOM, API or
storage dependency. The isolated point-34 prototype now uses both functions for
initial layouts and JSON restoration. Production drag/resize remain unchanged
until their roadmap points.

## Contract

The adapter requires unique, nonempty widget IDs and explicit `grid_columns: 12`.
Legacy 4-column/unmarked inputs must pass through the application's legacy restore
boundary first. The adapter never rescales, clamps, rounds, packs or compacts.
Existing holes and exact integer coordinates therefore survive a roundtrip.

Forward mapping: id → i, position.x/y → x/y, size.columns/rows → w/h.
Reverse mapping indexes the complete layout by ID and returns widgets in their
original order, replacing only position and size. It retains type, source
references, appearance, titles, query options and every other original property.
No new widget is inferred from a layout item and no absent widget is deleted.
All validation completes before any result is returned; failures throw
DashboardLayoutError and never modify either input. Returned widgets and their
geometry are new objects. Untouched nested metadata retains its original
references; this is an immutable update, not a deep-cloning utility.

The reverse function validates incoming geometry, not the old positions: it can
apply a resolved layout to widgets whose prior positions need repair. Forward
conversion validates the widget geometry itself. Both reject collisions in the
result. An empty widget set and empty layout roundtrip normally.

## Constraints and validation

The trusted options policy supplies `columns` (default 12, allowed 1–12) and
optional per-ID minW/maxW/minH/maxH overrides. Defaults are width 1–columns and
height 1–12, matching the existing production size range. Overrides must be
positive safe integers, ordered min ≤ max, within active column count and the
12-row size ceiling. Unknown constraint IDs are rejected. DashboardWidget has
no persisted RGL constraint fields, so callers retain this policy separately and
pass the same policy on both legs of a roundtrip.

RGL min/max fields from serialized input cannot relax the trusted policy.
Forward conversion regenerates the authoritative constraints; reverse conversion
never copies engine constraints, moved/static flags or other engine state into
DashboardWidget. This preserves constraints without extending the saved widget
schema or trusting client-supplied policy.

Rejected atomically:

- A non-array layout, null/non-object items, duplicate/unknown/missing IDs, or
  a layout count different from the complete widget set. Missing widgets are an
  error, not an implicit remove action. Deletion must explicitly change the
  widget set and regenerate the matching layout.
- NaN, Infinity, strings, fractional or unsafe integer geometry; negative X/Y;
  nonpositive dimensions; constraint violations; X + W outside the grid; unsafe
  Y + H. There is no arbitrary cap on row position beyond safe arithmetic.
- Overlapping rectangles. Edge-touching tiles are valid. The adapter reports
  collisions; it does not choose how to resolve them or mutate neighbors.
- Unnormalized widgets or invalid/unknown constraint policies.

Use the adapter at a committed layout boundary (restore, save, completed
interaction), not for transient overlapping drag placeholders. RGL remains
responsible for resolving interactions according to the point-34 collision policy.

## Responsive and legacy boundaries

A separate `columns: 6` call can validate a mobile layout, as the prototype does.
That result still contains the original widget metadata, including grid_columns;
columns is the active validation width, not a migration of the saved schema.
It is the caller's responsibility to keep the mobile result separate from the
canonical desktop widgets. No automatic breakpoint persistence is introduced.
The prototype demonstrates this separation and retains desktop through a mobile
roundtrip. The later responsive/saved-dashboard points must define production
persistence behavior.

This adapter operates on already normalized units and does not call
layoutDashboardWidgets or restoreDashboardWidgets. Those existing functions have
packing/legacy behavior beyond field conversion. See the
[point-34 compatibility analysis](react-grid-layout-prototype.md) for differences
between grid units, pixel geometry, compaction and current CSS auto-placement.

## Verification

25 adapter unit cases cover JSON roundtrip, ordering and metadata preservation,
no input mutation, trusted constraints, moves/resizes, missing and duplicate
widgets, malformed geometry, collisions/touching edges, legacy rejection and
separate narrower layouts. The six existing dashboard helper tests also pass.
The point-34 browser suite exercises the adapter through the actual prototype,
including serialization/restore, invalid bounds, drag/resize constraints and
breakpoint restoration in light/dark themes. TypeScript and builds validate that
only type imports couple this module to RGL.

From `web`:

```text
npm run lint
npm run typecheck-storybook
npx vitest run src/lib/dashboard-layout.test.ts src/lib/dashboard-widgets.test.ts
npm run build-storybook
npm run test:e2e:storybook -- --grep "evaluation-gridlayoutprototype|RGL prototype"
npm run build
```
