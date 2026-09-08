import { expect, it } from "vitest";
import type { BoxplotSeriesOption, CustomSeriesRenderItemAPI, CustomSeriesRenderItemParams, ScatterSeriesOption } from "echarts";
import { distributionFixture } from "@/test/fixtures/ml";
import { distributionModel } from "./distribution";
import { distributionOption, histogramItem } from "./distribution-option";

it("preserves irregular bin edges and counts, including zero bins and the final upper edge", () => {
  const item = distributionFixture();
  item.bins = [{ lower: -2, upper: 0, count: 2 }, { lower: 0, upper: 8, count: 0 }, { lower: 8, upper: 20, count: 7 }];
  const model = distributionModel("histogram", [item], ["red"]);
  expect(model.min).toBe(-2); expect(model.max).toBe(20);
  expect((distributionOption(model).series as { data: number[][] }[])[0].data).toEqual([[-2, 0, 2], [0, 8, 0], [8, 20, 7]]);
  const shape = histogramItem({} as CustomSeriesRenderItemParams, { value: (index: number) => [-2, 0, 2][index], coord: ([x, y]: number[]) => [x * 10, 100 - y * 10], visual: () => "red" } as unknown as CustomSeriesRenderItemAPI);
  expect(shape).toMatchObject({ type: "rect", shape: { width: 20, height: 20 } });
});

it("uses reported boxplot quartiles and whiskers, and renders outliers separately", () => {
  const item = distributionFixture();
  const model = distributionModel("boxplot", [item], ["red"]);
  const [box, outliers] = distributionOption(model).series as [BoxplotSeriesOption, ScatterSeriesOption];
  const s = item.summary;
  expect(box.data).toEqual([[0, s.whisker_low, s.q1, s.median, s.q3, s.whisker_high]]);
  expect(outliers.data).toEqual([[15, 0]]);
  expect(model.max).toBe(15);
  expect(box.name).toBe(outliers.name);
});

it("keeps provided density values and samples unchanged while ordering a copied curve", () => {
  const item = distributionFixture(); item.density.reverse();
  const original = structuredClone(item);
  const model = distributionModel("violin", [item], []);
  expect(model.series[0].density[0].x).toBeLessThan(model.series[0].density.at(-1)!.x);
  expect(model.series[0].density.map(point => point.density).sort()).toEqual(original.density.map(point => point.density).sort());
  expect(item).toEqual(original);
});

it("preserves source colors, groups, units and scores and rejects unusable bins", () => {
  const item = distributionFixture(); item.scores = { psi: 0.12 };
  const model = distributionModel("histogram", [item, { ...item, id: 4, group: "Training" }], ["red"], { schema_version: 1, series: { [`distribution:${item.name}`]: { color: "blue" } } });
  expect(model.series.map(item => item.key)).toEqual(["distribution-0", "distribution-1"]);
  expect(model.series[0]).toMatchObject({ color: "blue", scores: { psi: 0.12 } });
  expect(model.unit).toBe("ms");
  expect(distributionModel("histogram", [{ ...item, bins: [{ lower: 0, upper: 0, count: 1 }, { lower: 0, upper: 2, count: NaN }] }], []).series).toEqual([]);
  expect(distributionModel("boxplot", [], []).series).toEqual([]);
});
