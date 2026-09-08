import { expect, it } from "vitest";
import { regressionFixture } from "@/test/fixtures/ml";
import { regressionChart } from "./adapters";
import { regressionDomains, regressionOption, regressionReferenceLayer, regressionScatterLayers } from "./regression-option";

it("keeps common padded domains and an independent identity reference", () => {
  const model = regressionChart(regressionFixture(), { residual: false, basis: "actual" }, ["red", "blue"]);
  const domains = regressionDomains(model);
  expect(domains.x).toEqual(domains.y); expect(domains.x[0]).toBeLessThan(0);
  expect(regressionScatterLayers(model)).toMatchObject([{ type: "scatter", itemStyle: { color: "red" } }, { type: "scatter", itemStyle: { color: "blue" } }]);
  expect(regressionReferenceLayer(model)).toMatchObject({ silent: true, data: [], markLine: { data: [[{ coord: [domains.x[0], domains.x[0]] }, { coord: [domains.x[1], domains.x[1]] }]] } });
});
it.each(["actual_minus_prediction", "prediction_minus_actual"])("retains signed residuals and zero reference for %s", definition => {
  const table = regressionFixture(); table.metadata = { ...table.metadata, residual_definition: definition };
  for (const basis of ["actual", "prediction"] as const) {
    const model = regressionChart(table, { residual: true, basis }, []);
    const row = table.items[1].values;
    expect(model.points[1].x).toBe(row[basis]);
    expect(model.points[1].y).toBe((Number(row.actual) - Number(row.prediction)) * (definition === "actual_minus_prediction" ? 1 : -1));
    expect(regressionReferenceLayer(model)).toMatchObject({ markLine: { data: [{ yAxis: 0 }] } });
    const domains = regressionDomains(model); expect(domains.y[0]).toBeLessThan(0); expect(domains.y[1]).toBeGreaterThan(0);
  }
});
it("preserves units, summaries and escaped grouped tooltips", () => {
  const table = regressionFixture(); table.columns[0].unit = "ms"; table.items[0].values.group = "<script>";
  const model = regressionChart(table, { residual: false, basis: "actual" }, []), option = regressionOption(model);
  expect(option.xAxis).toMatchObject({ name: "Actual (ms)" });
  expect(model.summaries[0].title).toBe("RMSE");
  const tooltip = option.tooltip as { formatter: (p: unknown) => string };
  expect(tooltip.formatter({ seriesIndex: 0, dataIndex: 0 })).toContain("&lt;script&gt;");
  expect(tooltip.formatter({ seriesIndex: 0, dataIndex: 0 })).toContain("ms");
});
it("keeps finite nonzero domains for empty and coincident points", () => {
  const table = regressionFixture(); table.items = table.items.slice(0, 1); table.items[0].values = { actual: 0, prediction: 0 };
  for (const data of [table, undefined]) for (const residual of [true, false]) {
    const domains = regressionDomains(regressionChart(data, { residual, basis: "actual" }, []));
    for (const domain of [domains.x, domains.y]) { expect(domain.every(Number.isFinite)).toBe(true); expect(domain[1]).toBeGreaterThan(domain[0]); }
  }
});
