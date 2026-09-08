import type { TablePage } from "@/types";

export const projectionLimit = 20_000;
const pageSize = 500;
/** Bounded sampled pages: use offsets because sampled order is not cursor order. */
export async function loadProjection(fetchPage: (query: string) => Promise<TablePage>, signal?: AbortSignal): Promise<TablePage> {
  const query = (offset: number) => `limit=${pageSize}&sample=true&offset=${offset}`;
  signal?.throwIfAborted();
  const first = await fetchPage(query(0));
  const items = [...first.items];
  const end = Math.min(projectionLimit, first.total);
  for (let offset = pageSize; offset < end && first.items.length === pageSize; offset += pageSize * 4) {
    signal?.throwIfAborted();
    const offsets = Array.from({ length: 4 }, (_, i) => offset + i * pageSize).filter(value => value < end);
    const pages = await Promise.all(offsets.map(value => fetchPage(query(value))));
    items.push(...pages.flatMap(page => page.items));
  }
  signal?.throwIfAborted();
  return { ...first, items: [...new Map(items.map(item => [item.cursor, item])).values()].slice(0, projectionLimit) };
}
export type ProjectionColor = "label" | "cluster" | "color";
export function projectionModel(table: TablePage | undefined, colorBy: ProjectionColor, colors: readonly string[]) {
  const points = table?.items.flatMap(row => {
    const v = row.values;
    if (typeof v.x !== "number" || typeof v.y !== "number" || !Number.isFinite(v.x) || !Number.isFinite(v.y)) return [];
    return [{ id: String(v.sample_id ?? row.cursor), cursor: row.cursor, x: v.x, y: v.y,
      z: typeof v.z === "number" && Number.isFinite(v.z) ? v.z : undefined,
      label: typeof v.label === "string" ? v.label : undefined, cluster: typeof v.cluster === "string" ? v.cluster : undefined,
      color: typeof v.color === "string" ? v.color : undefined }];
  }) ?? [];
  const groups = new Map<string, { name: string; color: string | undefined; data: number[][] }>();
  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
  points.forEach((point, index) => {
    xmin = Math.min(xmin, point.x); xmax = Math.max(xmax, point.x); ymin = Math.min(ymin, point.y); ymax = Math.max(ymax, point.y);
    const name = point[colorBy] ?? "Unassigned";
    if (!groups.has(name)) groups.set(name, { name, color: colors[groups.size % colors.length], data: [] });
    groups.get(name)!.data.push([point.x, point.y, point.z == null ? 7 : 2 * Math.max(2.5, Math.min(7, 3.5 + Math.abs(point.z) * .25)), index]);
  });
  const span = points.length ? Math.max(xmax - xmin, ymax - ymin, 1e-9) * 1.1 : 1;
  const xmid = points.length ? xmin / 2 + xmax / 2 : 0, ymid = points.length ? ymin / 2 + ymax / 2 : 0;
  return { points, groups: [...groups.values()], xDomain: [xmid - span / 2, xmid + span / 2], yDomain: [ymid - span / 2, ymid + span / 2] };
}
export type ProjectionModel = ReturnType<typeof projectionModel>;
