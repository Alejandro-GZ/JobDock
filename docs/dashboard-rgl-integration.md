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

WidgetPalette insertion, deletion and manual resize still use the existing packing
helpers. Point 37 replaces resize, point 38 introduces responsive layouts, and
point 39 covers the broader saved-layout compatibility migration. This point does
not introduce a new persisted schema or mobile layout.

Verification covers adapter/restoration unit tests, TypeScript, production/report
builds, light/dark browser runs with both motion preferences, grip movement,
keyboard collisions, save/reload geometry, read-only mode, manual resize, removal,
palette insertion and the offline multi-dashboard report. Tests wait for editor
geometry to settle before pointer operations and check computed reduced-motion CSS.
