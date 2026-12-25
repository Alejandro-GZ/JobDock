# Dashboard layout engine

## Current editor

The sections below record how points 36–38 were built. The editor now behaves as
follows; where they differ, this section wins.

- **Collisions:** dropping or growing a tile over others no longer blocks. A tile
  dropped on one of a compatible size swaps places with it; otherwise the
  neighbours move down. `src/lib/dashboard-arrange.ts` computes this from the
  layout at the start of the gesture, so moving back restores everything.
  Intentional gaps are kept; **Close gaps** removes them on request.
- **Resizing:** from the left, right, bottom and both lower corners. Handles exist
  only while editing. On the move handle, arrows move and Shift+arrows resize.
- **Live widgets:** real charts stay visible while editing. A transparent
  `[data-widget-surface]` layer handles selection and drag.
- **Inspector:** Data, Format and Theme tabs apply each valid change immediately.
  Temporarily invalid input stays in the form and the canvas keeps the last valid
  version. Changing the visual type keeps place, title and compatible sources.
- **Undo/redo:** covers every edit in the session (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z).
  Ctrl+D duplicates, Delete removes and Escape clears the selection.
- **Viewing:** the time range bar is temporary and never saved. Charts sharing an
  axis share the crosshair. Widgets can be expanded, and numeric ones exported to CSV.

### Saved dashboards (point 39)

The persisted schema did not change, so no migration is needed. Two-column and
four-column layouts are scaled to twelve columns, valid twelve-column layouts load
exactly in place, and overlapping ones are repacked without losing widgets.
`src/lib/dashboard-compatibility.test.ts` holds payloads from earlier releases.

## Internal drag (point 36)

`DashboardGrid` now renders production and offline dashboard tiles with React Grid
Layout 2.2.4. Native `DragEvent`, `dataTransfer` and the custom insertion preview
remain confined to the widget/appearance palettes; internal drag uses RGL's mouse
and touch handling. The dedicated grip is focusable and arrow keys move one cell
through RGL's `moveElement` with the same collision policy.

The grid uses 12 columns, 4px gaps and a row height of `(containerHeight - 44) / 12`
(minimum 1px), measured with ResizeObserver. Explicit x/y coordinates determine
placement in both edit and viewing modes. Overflow rows remain scrollable.
Dragging is enabled only in edit mode and starts only on the grip, leaving
configuration, appearance, source and resize controls independent.

`noCompactor` with `preventCollision: true` preserves holes and blocks overlaps.
RGL renders the transient drag placeholder; only the completed layout is converted
back through the validated adapter and passed to the existing save callback.
Engine flags are not persisted. Canonical valid 12-column geometry survives
restoration; legacy and invalid layouts retain the existing packing recovery.

RGL owns positional transitions. The obsolete Motion tile wrapper is removed to
avoid competing transforms. Transitions are disabled during direct manipulation
and under reduced motion, with a CSS override for RGL's unlayered styles.

WidgetPalette insertion and deletion still use the existing packing helpers.
Point 39 covers the broader saved-layout compatibility migration. No new persisted
schema is introduced.

## Generated responsive views (point 38)

Breakpoints use the measured dashboard container width, so the job sidebar and
available content area are accounted for:

| View | Minimum width | Columns | Placement |
| --- | ---: | ---: | --- |
| Large desktop | 1200px | 12 | Canonical saved geometry |
| Desktop | 720px | 12 | Canonical saved geometry |
| Tablet | 480px | 6 | Generated widths, at least 3 columns |
| Mobile | 0px | 1 | Full-width widgets in visual reading order |

Compact layouts are generated deterministically from canonical x/y order. RGL's
vertical compactor places the derived items without overlaps. A minimum of four
56px rows keeps compact widgets readable; the dashboard scrolls vertically.
Desktop viewing retains holes and uses a minimum 32px row height. Large desktop
shares the desktop grid to avoid changing saved geometry solely for extra width.

Derived layouts are never sent to the save callback. Returning to desktop restores
the exact canonical geometry. There is no per-breakpoint persistence or independent
compact layout editor. Layout editing requires a viewport at least 1280px wide to
leave space for both palettes and the 12-column editor. Smaller screens show the
generated view and a notice if editing was requested; widening re-enables the
canonical editor. The editor keeps its existing row sizing and collision policy.
The job header wraps its controls to avoid horizontal page overflow on mobile.

Validation covers breakpoint boundaries, deterministic generation, bounds,
non-overlap, original geometry preservation, all four widths in both themes,
vertical access to the last widget, zero saves during breakpoint changes, compact
edit gating and return to desktop. Existing drag/resize tests and the offline report
also run against the responsive integration.

## RGL resize (point 37)

RGL now owns the southeast resize handle, pointer/touch processing, pixel-to-cell
conversion, collision checks and preview geometry. Resizing is available only in
edit mode. The adapter supplies minW/minH=1 and maxW/maxH=12 for every widget,
preserving the previous limits; there were no additional widget-type limits in
the manual editor. Trusted per-widget constraints remain supported by the adapter.
Only the southeast corner is configured, matching the previous editor.

The preview updates dimension labels without replacing the committed layout or
triggering persistence. onResizeStop validates and saves the final geometry once.
Neighbours and intentional holes stay in place, including after reload. Native
palette preview remains separate. The old global pointer listeners, manual size
rounding and resizeDashboardWidget packing helper have been removed.

Browser coverage in both themes and motion preferences checks collision blocking,
live preview without an intermediate save, unchanged neighbour geometry, committed
dimensions after reload, hidden handles outside editing, 1x1/12x12 limits and the
existing drag, keyboard, removal and palette flows. Adapter tests separately cover
trusted per-widget constraints. The offline report stays read-only.

Verification covers adapter/restoration unit tests, TypeScript, production/report
builds, light/dark browser runs with both motion preferences, grip movement,
keyboard collisions, save/reload geometry, read-only mode, RGL resize, removal,
palette insertion and the offline multi-dashboard report. Tests wait for editor
geometry to settle before pointer operations and check computed reduced-motion CSS.
