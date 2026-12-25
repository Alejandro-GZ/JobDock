# Keyboard audit

Every main task can be completed without a mouse. `e2e/keyboard.spec.ts`,
`e2e/command-palette.spec.ts` and `e2e/dashboard-motion.spec.ts` keep it that way:
their helper reaches controls by pressing Tab, so one that cannot be reached fails.

| Area | How it works |
| --- | --- |
| Navigation | "Skip to content" is the first stop. The rail expands while focus is inside. The phone menu keeps focus and closes with Escape. |
| Command palette | Ctrl or Cmd+K. Finds pages, jobs, builds and nodes, and offers the actions of the current page. |
| Dialogs and side panels | Focus stays inside, Escape closes, and focus returns to what opened them. |
| Menus | Enter opens, arrows move, Escape returns to the button. |
| Tables | Rows are opened through the link in their name. Headers sort with Enter or Space. Scroll areas can be focused and scrolled. |
| Forms | Labels, errors and hints are announced with their field. A failed submit moves focus to the first error. |
| Tabs and dashboards | Arrow keys change tab. |
| Editing a dashboard | See below. |

## Editing a dashboard

- Library: Enter adds a widget. Space picks it up, arrows move it, Space drops it
  and Escape cancels.
- Placed widgets: the grip moves them one cell per arrow key. Size, type, data and
  appearance are in the inspector.
- Colors and palettes: Enter applies them to the selected widget; Space drags them.
- Undo and redo: Ctrl or Cmd+Z, with Shift to redo.

## Charts

Charts do not need the keyboard to be understood: they have a text summary or a
data list. Their toolbar covers zoom, reset, legend and filtering to the visible
range. Checkpoint markers can be focused and opened. Dragging across a chart to
select a range has no keyboard equivalent; use a slicer, which has from/to fields.

## Fixed during the audit

- Dialogs opened from a row, a menu item or a shortcut dropped focus at the top of
  the page when they closed. `lib/use-return-focus.ts` now handles it for every
  dialog, alert and side panel.
- Node rows were focusable without being announced as something to open. The node
  name is now a link.
- Checkpoint markers in dashboard charts could not be focused and had no label.
- Drag and drop from the widget library worked only with a pointer.

Automated tests do not replace trying the application with a screen reader.
