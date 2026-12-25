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
  for (const filter of params.getAll("filter")) {
    const separator = filter.indexOf("="), key = filter.slice(0, separator), value = filter.slice(separator + 1).toLowerCase();
    rows = rows.filter(row => String(row.values[key] ?? "").toLowerCase().includes(value));
  }
  const sort = params.get("sort"), direction = params.get("order") === "desc" ? -1 : 1;
  if (sort) rows.sort((a, b) => {
    const av = a.values[sort], bv = b.values[sort];
    if (typeof av === "number" && typeof bv === "number") return direction * (params.get("absolute") === "true" ? Math.abs(av) - Math.abs(bv) : av - bv);
    return direction * String(av).localeCompare(String(bv));
  });
  const offset = Math.max(0, Number(params.get("offset") ?? 0)), limit = Math.max(1, Number(params.get("limit") ?? 50));
  return HttpResponse.json({ ...source, name, total: rows.length, items: rows.slice(offset, offset + limit) });
})];
