import { describe, expect, it } from "vitest";
import { confusionFixture, curveFixture, dataGridFixture, datasetSizes, distributionFixture, importanceFixture, projectionFixture, regressionFixture, remoteTableFixture, shapFixture, tableFactories, tableScenarios, themes, timeSeriesFixture } from "./index";

describe("deterministic reusable fixtures", () => {
  it.each(Object.entries(datasetSizes))("defines the %s dataset size", (scenario, size) => {
    const table = dataGridFixture(scenario as keyof typeof datasetSizes);
    expect(table.total).toBe(size);
    expect(table.items).toHaveLength(size);
    expect(new Set(table.items.map(row => row.cursor)).size).toBe(size);
  });
  it.each(Object.keys(tableFactories))("%s is reproducible, serializable and returns independent data", name => {
    const first = tableFactories[name](), original = structuredClone(first);
    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
    first.columns[0].name = "changed";
    if (first.items.length) first.items[0].values.changed = true;
    expect(tableFactories[name]()).toEqual(original);
    for (const row of original.items) {
      expect(Number.isFinite(Date.parse(row.timestamp))).toBe(true);
      for (const value of Object.values(row.values)) if (typeof value === "number") expect(Number.isFinite(value)).toBe(true);
    }
  });
  it("keeps empty schema, null and absent values distinct", () => {
    expect(dataGridFixture("empty").columns).toHaveLength(3);
    expect(dataGridFixture("empty").items).toEqual([]);
    const rows = dataGridFixture("missing").items;
    expect(rows[0].values.score).toBeNull();
    expect(Object.hasOwn(rows[1].values, "label")).toBe(false);
  });
  it("represents every declared edge case", () => {
    expect(tableScenarios).toHaveLength(10);
    expect(String(dataGridFixture("long-labels").items[0].values.label).length).toBeGreaterThan(150);
    expect(dataGridFixture("negative").items.every(row => Number(row.values.score) < 0)).toBe(true);
    const extreme = dataGridFixture("extreme").items.map(row => row.values.score);
    expect(extreme).toContain(1e12); expect(extreme).toContain(1e-12); expect(extreme).toContain(-1e12);
    const categories = dataGridFixture("high-cardinality");
    expect(new Set(categories.items.map(row => row.values.label)).size).toBe(categories.total);
  });
  it("separates transport states from an empty successful response and theme", () => {
    expect(remoteTableFixture("loading")).toEqual({ state: "loading" });
    expect(remoteTableFixture("error")).toMatchObject({ state: "error", error: { status: 503 } });
    expect(remoteTableFixture("empty")).toMatchObject({ state: "success", data: { total: 0 } });
    expect(themes).toEqual(["light", "dark"]);
  });
  it.each(["roc_curve", "precision_recall_curve", "calibration_curve"] as const)("%s has bounded, ordered probabilities", type => {
    const data = curveFixture(type), x = data.columns[0].name;
    expect(data.items[0].values[x]).toBe(0);
    expect(data.items.at(-1)!.values[x]).toBe(1);
    for (const row of data.items) for (const value of Object.values(row.values)) { expect(value).toBeGreaterThanOrEqual(0); expect(value).toBeLessThanOrEqual(1); }
    expect(data.items.map(row => row.values[x])).toEqual(data.items.map(row => row.values[x]).sort((a, b) => Number(a) - Number(b)));
    expect(curveFixture(type, "Classifier B").items).not.toEqual(data.items);
  });
  it("computes ROC area from curve geometry", () => {
    const { items, metadata } = curveFixture("roc_curve");
    const area = items.slice(1).reduce((sum, row, i) => sum + (Number(row.values.fpr) - Number(items[i].values.fpr)) * (Number(row.values.tpr) + Number(items[i].values.tpr)) / 2, 0);
    expect(metadata?.summary).toEqual({ auc: area });
    expect(() => curveFixture("roc_curve", "Classifier A", 1)).toThrow();
  });
  it("contains signed importance, SHAP and regression residuals", () => {
    expect(importanceFixture().items.some(row => Number(row.values.value) < 0)).toBe(true);
    expect(shapFixture().items.some(row => Number(row.values.shap_value) < 0)).toBe(true);
    expect(shapFixture().items.some(row => Number(row.values.shap_value) > 0)).toBe(true);
    for (const row of regressionFixture().items) expect(Number(row.values.actual) - Number(row.values.prediction)).toBeCloseTo(Number(row.values.residual));
    expect(confusionFixture().values[2]).toEqual([0, 0, 0]);
    expect(projectionFixture(1).total).toBe(1);
  });
  it("distribution summaries and bins agree with samples", () => {
    const { samples, bins, summary } = distributionFixture();
    expect(summary.count).toBe(samples.length);
    expect(bins.reduce((sum, bin) => sum + bin.count, 0)).toBe(samples.length);
    expect(summary.mean).toBe(samples.reduce((a, b) => a + b, 0) / samples.length);
    expect(summary.outliers).toEqual([15]);
    expect(summary.whisker_high).toBeLessThan(15);
  });
  it("time series are chronological and anomaly markers match the injected points", () => {
    const normal = timeSeriesFixture(), anomalous = timeSeriesFixture(true);
    expect(anomalous).toEqual(timeSeriesFixture(true));
    expect(anomalous.metadata?.anomaly_steps).toEqual([30, 80]);
    anomalous.points.forEach((point, i) => {
      expect(point.value - normal.points[i].value).toBeCloseTo([30, 80].includes(i) ? 12 : 0);
      if (i) expect(Date.parse(point.captured_at) - Date.parse(anomalous.points[i - 1].captured_at)).toBe(60_000);
    });
    expect(anomalous.max).toBe(Math.max(...anomalous.points.map(point => point.value)));
  });
});
