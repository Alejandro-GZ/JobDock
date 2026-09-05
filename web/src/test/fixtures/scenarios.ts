import type { TableColumn, TablePage } from "@/types";
import { timestamp } from "./baseline";

export const datasetSizes = { single: 1, small: 24, medium: 250, large: 5000 } as const;
export const themes = ["light", "dark"] as const;
export const fixtureError = { status: 503, code: "fixture_unavailable", detail: "The fixture data service is temporarily unavailable." } as const;
export type RemoteFixture<T> = { state: "loading" } | { state: "error"; error: typeof fixtureError } | { state: "success"; data: T };
export type TableScenario = "empty" | keyof typeof datasetSizes | "long-labels" | "negative" | "missing" | "extreme" | "high-cardinality";
export const tableScenarios: TableScenario[] = ["empty", "single", "small", "medium", "large", "long-labels", "negative", "missing", "extreme", "high-cardinality"];

/** Explicit columns preserve the contract for empty datasets and null values. */
export function makeTable(name: string, columns: TableColumn[], values: Record<string, unknown>[], metadata: TablePage["metadata"] = {}): TablePage {
  return { attempt_id: "story-attempt", name, subtype: name, columns: structuredClone(columns), metadata: structuredClone(metadata), total: values.length,
    items: values.map((values, i) => ({ cursor: i + 1, timestamp: new Date(Date.parse(timestamp) + i * 1000).toISOString(), values: structuredClone(values) })) };
}

export function dataGridFixture(scenario: TableScenario): TablePage {
  const count = scenario === "empty" ? 0 : scenario === "high-cardinality" ? 250 : datasetSizes[scenario as keyof typeof datasetSizes] ?? 24;
  const columns: TableColumn[] = [{ name: "sample", type: "string" }, { name: "label", type: "string", nullable: scenario === "missing" }, { name: "score", type: "number", nullable: scenario === "missing" }];
  return makeTable("data_grid", columns, Array.from({ length: count }, (_, i) => {
    const values: Record<string, unknown> = { sample: `sample-${i + 1}`, label: i % 2 ? "dog" : "cat", score: Number((.5 + (i % 25) / 50).toFixed(2)) };
    if (scenario === "long-labels") values.label = `Category ${i + 1}: classification results for the international evaluation dataset — ${"long label ".repeat(12)}`;
    if (scenario === "negative") values.score = -(i + 1) / 10;
    if (scenario === "missing") { if (i % 3 === 0) values.score = null; if (i % 3 === 1) delete values.label; }
    if (scenario === "extreme") values.score = [1e12, -1e12, 1e-12, -1e-12, 0][i % 5];
    if (scenario === "high-cardinality") values.label = `class-${String(i).padStart(3, "0")}`;
    return values;
  }));
}

export function remoteTableFixture(scenario: TableScenario | "loading" | "error"): RemoteFixture<TablePage> {
  if (scenario === "loading") return { state: "loading" };
  if (scenario === "error") return { state: "error", error: fixtureError };
  return { state: "success", data: dataGridFixture(scenario) };
}
