# Custom ML visualization policy (point 33)

Custom rendering remains permitted when it preserves domain behavior that a
proposed general chart replacement has not demonstrated. This is an explicit,
scoped exception to automatic migration, not an exemption from shared UI
infrastructure, accessibility or verification. No production renderer changes
in this point: its deliverable is this audited exception register and reuse policy.

## Exception register

| Widget / mode | Status and justification | Semantics a replacement must preserve | Reconsider when |
| --- | --- | --- | --- |
| [ShapSummaryWidget](../web/src/components/shap-summary-widget.tsx), `shap_summary` beeswarm | Retain custom. A plain scatter or aggregate bar is not a fidelity-equivalent substitute for the current per-feature attribution view. | Signed SHAP X values and zero reference; top 20 features ordered by mean absolute attribution (metadata when supplied, computed fallback otherwise); deterministic sample-ID jitter; feature-value color interpolation and muted missing feature values; feature/attribution/value tooltip; mode switching. | A candidate preserves these encodings, ordering and repeatable sample placement and passes visual/interaction comparison. The current implementation is deterministic jitter, **not** a collision-packed or density-estimated beeswarm; do not claim otherwise. |
| [StarPlot](../web/src/components/star-plot.tsx), `starplot` | Retain custom domain adapter and radial presentation until a radar replacement proves parity. A generic radar with a shared scale would change meaning. | Up to 16 independently normalized axes; last finite value within selected time range; historical/manual/zero-to-one ranges; units, labels and per-series colors; clamping; at least three axes; missing-axis availability and no filled polygon when incomplete. | A radar adapter keeps buildStarAxes semantics, missing-data behavior and labels, and compares successfully in both themes and narrow layouts. This is not a claim that ECharts radar cannot do so. |
| [HeatmapWidget](../web/src/components/heatmap-widget.tsx), `heatmap` / `correlation_heatmap` | Conditional hold from point 32, supported by [measured evidence](heatmap-evaluation.md). Canvas is faster on large matrices but the evaluated candidate fails null/gradient parity. | Null hatching and “No value”; exact nonuniform gradient offsets; correlation/manual domains; gaps and label/value settings; cell sizing, scrolling, units and resolution metadata. | The compatibility layers pass the point-32 gate and the complete candidate is benchmarked again. |
| [ConfusionMatrixWidget](../web/src/components/confusion-matrix-widget.tsx), `confusion_matrix` | Keep the specialized HTML grid pending its own comparison. Do not silently include it in a generic heatmap replacement. Its semantic grid and controls are part of the product. | Actual rows / predicted columns; absolute and row-normalized modes; zero-total rows; current null-to-zero behavior (different from HeatmapWidget); class labels, accessible row/column headers and gridcells; percentage text, action slot and responsive sizing. | A candidate retains the accessible matrix/control contract and both normalization modes. No performance or visual superiority over ECharts is asserted without a dedicated benchmark. |

The first two entries are domain-specific exceptions; the latter two are
compatibility holds. None is permanent or a blanket ban on a chart library.
An unlisted future domain visualization requires its own short exception entry:
name/mode, concrete semantics, why the proposed engine loses them, evidence and
a condition for reevaluation. “It is ML” and “it currently uses SVG” are not reasons.

## Not covered by these exceptions

- SHAP's `bar` mode is a standard horizontal mean-absolute-attribution chart.
  It remains colocated with beeswarm today, but does not inherit a permanent
  custom-rendering exception. A future split must preserve feature order and
  the existing toggle/controller.
- [PartialDependenceWidget](../web/src/components/partial-dependence-widget.tsx)
  is a standard ordered line with an optional confidence band. Preserve feature
  sorting, units, metadata and complete lower/upper bounds; its ML name does not
  by itself justify custom axes or ticks. It is not migrated in this policy point.
- Standard time-series, bars, areas, scatter and other ObservationPlot modes do
  not receive a blanket exception. Domain overlays or multi-unit interactions
  must be assessed individually rather than protecting an entire component.
- Evaluation curves, importance, distributions, projections and regression
  already use the shared engines from points 27–31. Distribution custom-series
  shapes remain inside ECharts; they are not standalone-axis exceptions.

## Required shared infrastructure

Apply these rules when adding or materially modifying an exception. Retaining
custom geometry never authorizes copying another complete chart framework.

| Concern | Reuse and boundary |
| --- | --- |
| Theme | JobDock CSS tokens (`card`, `foreground`, `muted-foreground`, `border`, `popover`) and dashboard-provided palettes. Use [chart model/theme contracts](../web/src/lib/charts/model.ts); canvas integrations resolve tokens through the [ECharts theme boundary](../web/src/lib/charts/echarts-theme.ts) where applicable. Semantic low/high colors remain explicit inputs, not a second app theme. |
| Tooltip | Reuse [Tooltip / TooltipContent / TooltipProvider](../web/src/components/ui/tooltip.tsx) for DOM anchors and focus/hover behavior. Keep content in a typed domain formatter, as in ChartModel.tooltip.format, with React text or escaped engine HTML. SVG title may remain a native fallback, but is not a keyboard-accessible rich-tooltip implementation. For coordinate-based overlays, extract a shared chart tooltip presenter rather than duplicating placement and styling or wrapping every dense mark in a separate provider. |
| Axis utilities | Reuse [linearTicks, axisTitle and responsivePlotBox](../web/src/lib/chart-geometry.ts) where Cartesian axes apply. Keep domain-specific transforms such as STAR normalization and SHAP jitter pure and separately testable. Radial geometry does not require meaningless Cartesian ticks. |
| Formatters | Reuse formatAxisValue from the same geometry module for ordinary numeric display. A domain formatter may compose it with units, percent conventions, labels or metadata; document a required precision difference instead of cloning Intl.NumberFormat helpers. |
| Responsive sizing | Reuse [useElementSize](../web/src/lib/use-element-size.ts) for DOM/SVG renderers, or the EChart boundary for engine renderers. Observe the actual host, including after loading/hidden states; avoid duplicate ResizeObservers and ensure disposal. A domain adapter may still decide plot aspect ratio or minimum cell size. |

Keep source/query state, persisted options and loading/error/empty presentation
outside pure domain geometry. Reuse [ChartState](../web/src/components/charts/chart-state.tsx)
when its model/result contract fits. Preserve selection on ordinary resize,
respect reduced motion, provide keyboard access to important information and
verify theme changes, empty/missing data and narrow containers. Do not replace
missing observations with numeric zero unless that is the documented domain rule.

## Current reuse audit — policy versus implementation

This inventory describes actual code at point 33; it does not claim all older
custom widgets already satisfy the target policy.

| Widget | Already shared | Existing gaps to consolidate on the next material change |
| --- | --- | --- |
| SHAP | Theme classes/tokens; supplied palette; formatAxisValue and linearTicks; shared Button. | Local resize observer, compact formatter and SVG-title tooltips; validate finite rows and loading/error lifecycle when extracting the renderer. |
| STAR | Theme classes/tokens; series appearance; shared chartRangePoints; pure buildStarAxes with tests. | Local resize observer, compact formatter, native-title tooltip and local fallback palettes. Keep its pure per-axis normalization. |
| Heatmap | Theme tokens; useElementSize; appearance inputs; tested null/domain behavior. | Local numeric/color helpers and native-title tooltips; point-32 label/legend limitations remain recorded. Exact color interpolation is domain behavior, not something to discard while deduplicating. |
| Confusion matrix | Theme tokens; useElementSize; shared Button; semantic HTML grid. | Native title tooltips and inline percent formatting; keep percent semantics and zero-row behavior when sharing presentation. |

These are consolidation obligations for subsequent implementation changes, not
claims of completed refactors or reasons to reopen the documentation-only scope
of point 33. A new exception should use the shared facilities from its first
implementation. A renderer change must list any remaining deviations explicitly.

## Review evidence and verification

For a proposed migration, compare old and new with identical fixtures, persisted
appearance and theme. Record semantics and interactions before performance:
missing/sign/normalization cases, units, labels, tooltips, accessible information,
mobile resize, and the self-contained offline report. Add capacity/DOM/timing
measurements where size is the reason for replacing the renderer. Keep the
existing renderer until the replacement satisfies the documented contract.

This point audits the four source components and their shared utilities, links
the completed heatmap benchmark, and runs existing STAR normalization/missing-axis
and heatmap null/domain tests. No benchmark or fidelity claim for SHAP/STAR is
invented. Policy/link review is the primary validation for this documentation change.
