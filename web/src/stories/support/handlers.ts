import { delay, http, HttpResponse } from "msw";
import { fixtureError, tableFactories } from "@/test/fixtures";
import type { TablePage } from "@/types";

// Pages of one table share its rows; large fixtures are too slow to rebuild per request.
const built = new Map<string, TablePage>();
function fixtureTable(name: string) {
  if (!built.has(name) && Object.hasOwn(tableFactories, name)) built.set(name, tableFactories[name]());
  return built.get(name);
}

export const tableHandlers = [http.get("/api/v1/jobs/story-job/tables", async ({ request }) => {
  const params = new URL(request.url).searchParams, name = params.get("name") ?? "";
  if (name === "fixture-loading") { await delay("infinite"); return HttpResponse.json({}); }
  if (name === "fixture-error") return HttpResponse.json({ code: fixtureError.code, detail: fixtureError.detail }, { status: fixtureError.status });
  const source = fixtureTable(name);
  if (!source) return HttpResponse.json({ detail: "Unknown Storybook table fixture" }, { status: 404 });
  let rows = [...source.items];
  // Like the server: "filter" is exact, "search" matches part of the text.
  for (const parameter of ["filter", "search"]) for (const filter of params.getAll(parameter)) {
    const separator = filter.indexOf("="), key = filter.slice(0, separator), value = filter.slice(separator + 1);
    rows = rows.filter(row => { const text = String(row.values[key] ?? ""); return parameter === "filter" ? text === value : text.toLowerCase().includes(value.toLowerCase()); });
  }
  const sort = params.get("sort"), direction = params.get("order") === "desc" ? -1 : 1;
  if (sort) rows.sort((a, b) => {
    const av = a.values[sort], bv = b.values[sort];
    if (typeof av === "number" && typeof bv === "number") return direction * (params.get("absolute") === "true" ? Math.abs(av) - Math.abs(bv) : av - bv);
    return direction * String(av).localeCompare(String(bv));
  });
  const offset = Math.max(0, Number(params.get("offset") ?? 0)), limit = Math.max(1, Number(params.get("limit") ?? 50));
  return HttpResponse.json({ ...source, name, total: rows.length, items: rows.slice(offset, offset + limit) });
}), http.get("/api/v1/jobs/story-job/tables/values", ({ request }) => {
  const params = new URL(request.url).searchParams, source = fixtureTable(params.get("name") ?? ""), column = source?.columns.find(item => item.name === params.get("column"));
  if (!source || !column) return HttpResponse.json({ detail: "Unknown Storybook table fixture" }, { status: 404 });
  const values = source.items.map(row => row.values[column.name]).filter(value => value != null), numbers = values.filter(value => typeof value === "number");
  if (numbers.length) return HttpResponse.json({ column: column.name, type: column.type, items: [], total: numbers.length, min: Math.min(...numbers), max: Math.max(...numbers) });
  const counts = new Map<string, number>();
  for (const value of values) counts.set(String(value), (counts.get(String(value)) ?? 0) + 1);
  const items = [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  return HttpResponse.json({ column: column.name, type: column.type, items: items.slice(0, Number(params.get("limit") ?? 100)), total: items.length });
})];
