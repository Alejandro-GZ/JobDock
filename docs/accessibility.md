# Storybook accessibility

Point 4 adds `@storybook/addon-a11y` and mandatory axe checks to the existing
Storybook browser suite. Run from `web/`:

```sh
npm run typecheck-storybook
npm run build-storybook
npm run test:e2e:storybook
```

The suite discovers every built story and audits it in light and dark mode,
including loading and error fixtures. It fails on **any** axe violation, with
no disabled rules or component exceptions. CI already runs this command and
uploads failure artifacts. Each audit attaches axe's full results, including
items requiring manual review, to the Playwright result.

Both runners inspect the story surface and portaled dialogs, alert dialogs,
menus and tooltips. Storybook uses automatic scans and `a11y.test: "error"`.
The E2E URL sets `a11yRunner=playwright` to put only the addon's automatic runner
in manual mode through `initialGlobals.a11y.manual` (the Storybook 10 API):
Playwright runs the required audit after the content is ready.
This avoids overlapping axe runs; it does not skip rules, stories or failures.

Browser interaction tests also verify keyboard selection in the columns menu,
tooltip access via focus, focus containment and restoration in Dialog/Sheet,
job menu focus, tab access to scrollable feature values and chart markers,
and the numeric state exposed by progress bars.

Repairs include matrix row semantics and contrasting value labels, accessible
SVG names, a group role for charts containing interactive markers, an explicit
unavailable gauge state, keyboard access to scrolling content, dark destructive
button contrast and Radix checkbox menu items without nested inputs.

Automated results apply to these rendered stories and tested states. They do
not certify the entire application: reading order, screen-reader usability,
meaningful chart alternatives and graphical contrast still need human review.
There are currently no rule exceptions. Any future exception must record its
story, rule, reason and follow-up individually; never disable a rule globally.

See the official [Storybook accessibility testing documentation](https://storybook.js.org/docs/writing-tests/accessibility-testing).
