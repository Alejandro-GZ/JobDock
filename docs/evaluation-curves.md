# Evaluation curves migration (point 27)

EvaluationCurveWidget now queries tables and delegates to a pure adapter
(`lib/charts/evaluation.ts`) and an ECharts renderer
(`components/charts/evaluation-chart.tsx`). There is no SVG geometry, tick,
path or circle construction in the widget. ECharts line series render the
reported points with visible symbols and highlight the hovered model.

## Preserved behavior and explicit states

- ROC uses false-positive/true-positive rates, precision–recall uses
  recall/precision, and calibration uses predicted probability/observed fraction.
  Both axes remain bounded to [0, 1]. Server order and repeated x coordinates
  are preserved; nonnumeric, nonfinite or out-of-range probabilities are omitted,
  not clamped. A single valid point remains visible.
- Queries retain their job/attempt/source keys, 500-row limit, 10-second stale
  time and eight-source cap. Source identity stays distinct even when model
  display names match. No backend or dashboard schema changes are needed.
- Loading, no compatible points and request failure use ChartState. Any failed
  source produces an explicit error instead of silently showing an incomplete
  multi-model comparison. The widget does not pretend to have loaded rows beyond
  the existing 500-row query limit.
- Model names and reported summary metadata remain visible in the legend.
  Numeric summaries retain three-decimal formatting; other metadata remains
  text. Summaries are not recomputed from the displayed/truncated curve.
- Per-source appearance colors take precedence over the supplied dashboard
  palette. Without a supplied palette, charts use the reactive JobDock theme.
  Hiding a model retains its series slot so other models retain their colors.
- Native legend buttons support keyboard toggling, expose pressed state and
  remain separate from the plotted area. Tooltips include axis labels, values
  and finite thresholds (including zero); model text is escaped before HTML
  formatting. Point hover emphasizes its series.
- ROC has a chance diagonal and calibration an ideal diagonal, using an engine
  markLine and centralized theme color. Precision–recall has no diagonal.
  The reference remains present even when model curves are hidden.

The EChart wrapper handles resize, disposal, theme changes and motion preferences.
The renderer uses no point-animation transitions. Widget controllers retain
ownership of fetching; the renderer owns transient legend visibility.

## Verification and bundle impact

Sixteen unit/integration checks cover the three mappings, repeated/invalid points,
thresholds, summaries, duplicate model names, custom colors, series toggles,
query bounds and engine lifecycle. Twenty-eight light/dark Storybook browser
checks cover all variants, tooltips, reference lines, keyboard legends, mobile
resize and axe accessibility. Six production route checks confirm lazy loading.
The offline report test renders all three curve types and toggles a model under
its restrictive CSP with no network requests or runtime errors.

This is the first production ECharts consumer. The existing deferred widget
chunk includes the engine (1,139.08 kB / 383.29 kB gzip). The self-contained
report JS grows from 799.28 kB / 250.14 kB gzip to 1,938.43 kB / 633.62 kB gzip.
Report CSS is 83.27 kB / 14.51 kB gzip. The engine remains deferred in the live
application; the offline report necessarily embeds it. Bundle analysis and
engine-specific loading remain scheduled in roadmap points 52–54.

Commands from `web`:

```text
npm run lint
npm run typecheck-storybook
npx vitest run src/lib/charts/evaluation.test.ts src/components/tabular-observability.test.tsx src/components/charts/echart.test.tsx
npm run build-storybook
npm run build
npm run test:e2e:storybook -- --grep "widgets-evaluationcurvewidget|Evaluation curve"
npm run test:e2e:report -- --output=test-results/report
npm run test:e2e:routes -- --grep "Overview defers|A direct lazy|Job Detail loads"
```
