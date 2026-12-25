import type { TablePage, TableValues } from "@/types";
import { parseTableFilters, rowMatches } from "./dashboard-filters";

export type OfflineLogFragment = {
  stream: "stdout" | "stderr";
  text: string;
};

type OfflineDashboardSnapshot = {
  attemptID: string;
  tables: Record<string, TablePage>;
  logFragments: OfflineLogFragment[];
};

let snapshot: OfflineDashboardSnapshot | undefined;

export function configureOfflineDashboardSnapshot(value: OfflineDashboardSnapshot) {
  snapshot = value;
}

export function clearOfflineDashboardSnapshot() {
  snapshot = undefined;
}

export function offlineDashboardTable(attemptID: string, name: string, query: string) {
  const source = snapshot?.attemptID === attemptID ? snapshot.tables[name] : undefined;
  if (!source) return undefined;
  const params = new URLSearchParams(query), filters = params.getAll("filter"), searches = params.getAll("search"), sort = params.get("sort"), descending = params.get("order") === "desc", absolute = params.get("absolute") === "true";
  const offset = nonNegativeInteger(params.get("offset"), 0), limit = Math.max(1, nonNegativeInteger(params.get("limit"), source.items.length || 1));
  const holds = (conditions: string[], matches: (value: string, expected: string) => boolean) => (item: TablePage["items"][number]) => conditions.every(condition => {
    const separator = condition.indexOf("=");
    return separator < 1 || matches(String(item.values[condition.slice(0, separator)] ?? ""), condition.slice(separator + 1));
  });
  let items = source.items.filter(holds(filters, (value, expected) => value === expected)).filter(holds(searches, (value, expected) => value.toLocaleLowerCase().includes(expected.toLocaleLowerCase())));
  const shared = parseTableFilters(params), known = new Set(source.columns.map(column => column.name));
  items = items.filter(item => rowMatches(item, shared.filter(filter => known.has(filter.field))));
  if (sort) items = [...items].sort((left, right) => compare(left.values[sort], right.values[sort], absolute) * (descending ? -1 : 1));
  const total = items.length, page = items.slice(offset, offset + limit);
  return { ...source, items: page, total, filtered_by: [...new Set(shared.map(filter => filter.field).filter(field => known.has(field)))], next_cursor: offset + page.length < total ? page.at(-1)?.cursor : undefined } satisfies TablePage;
}

export function offlineDashboardTableValues(attemptID: string, name: string, field: string, query: string): TableValues | undefined {
  const source = snapshot?.attemptID === attemptID ? snapshot.tables[name] : undefined, column = source?.columns.find(item => item.name === field);
  if (!source || !column) return undefined;
  const params = new URLSearchParams(query), known = new Set(source.columns.map(item => item.name)), shared = parseTableFilters(params).filter(filter => known.has(filter.field));
  const values = source.items.filter(item => rowMatches(item, shared)).map(item => item.values[field]).filter(value => value != null);
  const result = { attempt_id: attemptID, name, column: field, type: column.type, items: [], total: 0 };
  if (column.type === "number" || column.type === "integer") {
    const numbers = values.map(Number);
    return numbers.length ? { ...result, min: numbers.reduce((a, b) => Math.min(a, b)), max: numbers.reduce((a, b) => Math.max(a, b)) } : result;
  }
  const counts = new Map<string, number>();
  for (const value of values) counts.set(String(value), (counts.get(String(value)) ?? 0) + 1);
  const items = [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  return { ...result, items: items.slice(0, Math.max(1, nonNegativeInteger(params.get("limit"), 100))), total: items.length };
}

export function offlineDashboardLogFragments(attemptID: string, streams: readonly ("stdout" | "stderr")[]) {
  if (snapshot?.attemptID !== attemptID) return undefined;
  const selected = new Set(streams);
  return snapshot.logFragments.filter(fragment => selected.has(fragment.stream));
}

function nonNegativeInteger(value: string | null, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

function compare(left: unknown, right: unknown, absolute: boolean) {
  if (typeof left === "number" && typeof right === "number") {
    const a = absolute ? Math.abs(left) : left, b = absolute ? Math.abs(right) : right;
    return a === b ? 0 : a < b ? -1 : 1;
  }
  return String(left ?? "").localeCompare(String(right ?? ""), undefined, { numeric: true, sensitivity: "base" });
}
