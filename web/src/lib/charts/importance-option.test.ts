import { expect, it } from "vitest";
import type { BarSeriesOption } from "echarts";
import { importanceChart } from "./adapters";
import { importanceOption } from "./importance-option";
import { importanceFixture } from "@/test/fixtures/ml";

it("preserves signed values, server ordering and duplicate feature labels", () => {
  const table = importanceFixture();
  table.items = [-2, 0, 3].map((value, index) => ({ ...table.items[index], values: { feature: "same feature", value } }));
  table.columns.find(column => column.name === "value")!.unit = "ms";
  const model = importanceChart(table, ["blue", "green", "red"]);
  const option = importanceOption(model, 800);
  expect(option.yAxis).toMatchObject({ inverse: true, data: ["0", "1", "2"] });
  expect(option.xAxis).toMatchObject({ name: "Value (ms)" });
  expect((option.series as BarSeriesOption[])[0].data).toMatchObject([
    { value: -2, itemStyle: { color: "red" }, label: { position: "left" } },
    { value: 0, itemStyle: { color: "blue" } }, { value: 3, itemStyle: { color: "blue" } },
  ]);
  expect(model.series[0].points.map(point => point.value)).toEqual([-2, 0, 3]);
});

it("adapts long category labels to narrow widths without truncating the model", () => {
  const model = importanceChart(importanceFixture(), ["blue"]);
  const wide = importanceOption(model, 1000), narrow = importanceOption(model, 320);
  expect(wide.grid).toMatchObject({ left: 232 });
  expect((narrow.grid as { left: number }).left).toBeGreaterThan(70);
  expect((narrow.grid as { left: number }).left).toBeLessThan(150);
  expect(narrow.yAxis).toMatchObject({ axisLabel: { interval: 0, overflow: "truncate" } });
  expect(model.series[0].points[0].feature).toContain("very_long_descriptive_name");
});
