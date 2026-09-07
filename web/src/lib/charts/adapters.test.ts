import { expect, it } from "vitest";
import type { TablePage } from "@/types";
import { importanceChart, regressionChart } from "./adapters";
import { chartResult } from "./model";

function table(values: Record<string, unknown>[], metadata: TablePage["metadata"] = {}): TablePage {
  return { name: "fixture", attempt_id: "a", subtype: "table", columns: [{ name: "actual", type: "number", unit: "ms" }, { name: "value", type: "number", unit: "%" }], total: values.length,
    metadata, items: values.map((values, cursor) => ({ cursor, timestamp: "", values })) };
}
it("adapts importance without changing server order, sign, units or input", () => {
  const data = table([{ feature: "B", value: -2 }, { feature: "A", value: 0 }, { feature: "bad", value: Infinity }, { value: 3 }]);
  const before = structuredClone(data), model = importanceChart(data, []);
  expect(model.series[0].points.map(point => [point.feature, point.value])).toEqual([["B", -2], ["A", 0]]);
  expect(model.unit).toBe("%");
  expect(model.colors).toEqual(["var(--primary)"]);
  expect(model.tooltip.format(model.series[0].points[0])).toBe("-2 %");
  expect(model.total).toBe(4);
  expect(data).toEqual(before);
});
it("adapts residual definitions and x-axis selection while preserving groups", () => {
  const data = table([{ actual: 10, prediction: 8, group: "train" }, { actual: 2, prediction: 4, group: "test" }, { actual: NaN, prediction: 5 }], { residual_definition: "prediction_minus_actual" });
  const model = regressionChart(data, { residual: true, basis: "actual" }, ["red", "blue"]);
  expect(model.points).toEqual([{ x: 10, y: -2, group: "train" }, { x: 2, y: 2, group: "test" }]);
  expect(model.axes.x.title).toBe("Actual");
  expect(model.axes.y.title).toBe("Residual (prediction minus actual)");
  expect(model.series.map(series => series.color)).toEqual(["red", "blue"]);
  expect(model.legend.items.map(item => item.title)).toEqual(["train", "test"]);
  expect(model.tooltip.format(model.points[0])).toBe("train: x 10 ms, y -2 ms");
  expect(regressionChart(table([{ actual: 10, prediction: 8 }]), { residual: true, basis: "prediction" }, []).points[0]).toEqual({ x: 8, y: 2, group: "All" });
});
it("keeps prediction coordinates and rejects invalid/overflowing observations", () => {
  const data = table([{ actual: 5, prediction: 7 }, { actual: "5", prediction: 6 }, { actual: 1, prediction: Infinity }]);
  expect(regressionChart(data, { residual: false, basis: "prediction" }, []).points).toEqual([{ x: 5, y: 7, group: "All" }]);
  expect(regressionChart(table([{ actual: Number.MAX_VALUE, prediction: -Number.MAX_VALUE }]), { residual: true, basis: "actual" }, []).points).toEqual([]);
});
it("distinguishes loading, error, empty and ready with stale-data errors visible", () => {
  const model = importanceChart(table([{ feature: "A", value: 1 }]), ["red"]);
  expect(chartResult({ isLoading: true, isError: false }, model, "Empty").status).toBe("loading");
  expect(chartResult({ isLoading: false, isError: true }, model, "Empty").status).toBe("error");
  expect(chartResult({ isLoading: false, isError: false }, importanceChart(undefined, []), "Empty")).toEqual({ status: "empty", message: "Empty" });
  expect(chartResult({ isLoading: false, isError: false }, model, "Empty")).toEqual({ status: "ready", model });
});
