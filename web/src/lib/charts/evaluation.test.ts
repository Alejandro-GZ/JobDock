import { expect, it } from "vitest";
import { curveFixture } from "@/test/fixtures/ml";
import { evaluationChart } from "./evaluation";
import { evaluationOption } from "@/components/charts/evaluation-chart";
import type { LineSeriesOption } from "echarts";

it.each(["roc_curve", "precision_recall_curve", "calibration_curve"] as const)("adapts %s coordinates, thresholds and reference semantics", type => {
  const table = curveFixture(type);
  const model = evaluationChart(type, [{ name: "model", table }], []);
  expect(model.baseline).toBe(type !== "precision_recall_curve");
  expect(model.series[0].points).toHaveLength(21);
  expect(model.series[0].points[0]).toMatchObject({ x: 0, threshold: 1 });
  expect(model.series[0].points[20]).toMatchObject({ x: 1, threshold: 0 });
  expect(model.tooltip.format(model.series[0].points[20])).toContain("Threshold: 0");
  const option = evaluationOption(model, new Set());
  expect((option.series as LineSeriesOption[]).some(series => series.markLine)).toBe(model.baseline);
  expect(option.xAxis).toMatchObject({ min: 0, max: 1, name: model.axes.x.title });
  expect(option.yAxis).toMatchObject({ min: 0, max: 1, name: model.axes.y.title });
});

it("omits invalid probabilities without clamping, preserves order and repeated x values", () => {
  const table = curveFixture("roc_curve");
  table.items = [0.8, 0.2, 0.2, NaN, Infinity, -1, 2].map((x, index) => ({ ...table.items[0], values: { fpr: x, tpr: 0.5, threshold: index === 0 ? Infinity : 0 } }));
  const model = evaluationChart("roc_curve", [{ name: "model", table }], []);
  expect(model.series[0].points).toEqual([{ x: 0.8, y: 0.5 }, { x: 0.2, y: 0.5, threshold: 0 }, { x: 0.2, y: 0.5, threshold: 0 }]);
  expect(table.items).toHaveLength(7);
});

it("retains distinct sources with identical model names, colors, summaries and legend toggles", () => {
  const table = curveFixture("roc_curve");
  table.metadata = { ...table.metadata, summary: { auc: 0.83, note: "reported" } };
  const model = evaluationChart("roc_curve", [{ name: "a", table }, { name: "b", table }], ["red", "blue"], { "table:b": { color: "green" } });
  expect(model.series.map(series => series.id)).toEqual(["table:a", "table:b"]);
  expect(model.series.map(series => series.color)).toEqual(["red", "green"]);
  expect(model.series[0].summary).toBe("auc 0.830 · note reported");
  const series = evaluationOption(model, new Set(["table:a"])).series as LineSeriesOption[];
  expect(series[0].data).toEqual([]);
  expect(series[1].data).toHaveLength(21);
  expect(series[1].itemStyle?.color).toBe("green");
  expect(series[2].markLine).toBeTruthy();
});
