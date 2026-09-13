# Dashboard internal drag (point 36)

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
Point 38 introduces responsive layouts, and point 39 covers the broader saved-layout
compatibility migration. No new persisted schema or mobile layout is introduced.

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
