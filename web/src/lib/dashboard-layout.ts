import type { Layout, LayoutItem } from "react-grid-layout";
import type { DashboardWidget } from "./dashboard-widgets";

export type DashboardLayoutConstraints = { minW: number; maxW: number; minH: number; maxH: number };
export type DashboardLayoutOptions = {
  /** Active grid width; a mobile result must not overwrite the canonical desktop layout. */
  columns?: number;
  /** Trusted runtime policy, never read from a serialized RGL item. */
  constraints?: Readonly<Record<string, Partial<DashboardLayoutConstraints>>>;
};
export class DashboardLayoutError extends Error {
  constructor(message: string) { super(message); this.name = "DashboardLayoutError"; }
}
const fail = (message: string): never => { throw new DashboardLayoutError(message); };
const integer = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value);
function context(widgets: readonly DashboardWidget[], options: DashboardLayoutOptions) {
  const columns = options.columns ?? 12;
  if (!integer(columns) || columns < 1 || columns > 12) fail("Columns must be an integer between 1 and 12");
  const ids = new Set<string>();
  for (const widget of widgets) {
    if (!widget || typeof widget.id !== "string" || !widget.id.trim() || ids.has(widget.id)) fail("Widgets require unique nonempty IDs");
    if (widget.grid_columns !== 12) fail(`Widget ${widget.id} must be normalized to grid_columns=12 before conversion`);
    ids.add(widget.id);
  }
  const limits = new Map<string, DashboardLayoutConstraints>();
  if (options.constraints) for (const id of Object.keys(options.constraints)) if (!ids.has(id)) fail(`Unknown constraint widget ${id}`);
  for (const id of ids) {
    const configured = options.constraints && Object.hasOwn(options.constraints, id) ? options.constraints[id] : undefined;
    const value = { minW: 1, maxW: columns, minH: 1, maxH: 12, ...configured };
    if (!Object.values(value).every(v => integer(v) && v >= 1) || value.minW > value.maxW || value.maxW > columns || value.minH > value.maxH || value.maxH > 12) fail(`Invalid constraints for ${id}`);
    limits.set(id, value);
  }
  return { columns, ids, limits };
}
function checkedLayout(input: unknown, widgets: readonly DashboardWidget[], options: DashboardLayoutOptions): LayoutItem[] {
  const { columns, ids, limits } = context(widgets, options);
  if (!Array.isArray(input) || input.length !== widgets.length) fail("Layout must contain exactly one item per widget");
  const seen = new Set<string>();
  const result: LayoutItem[] = [];
  for (const candidate of input as unknown[]) {
    if (!candidate || typeof candidate !== "object") fail("Layout items must be objects");
    const item = candidate as Record<string, unknown>;
    if (typeof item.i !== "string" || !ids.has(item.i) || seen.has(item.i)) fail("Layout contains an unknown or duplicate widget ID");
    const id = item.i as string, { x, y, w, h } = item, bounds = limits.get(id)!;
    if (!integer(x) || !integer(y) || !integer(w) || !integer(h)) fail(`Invalid integer geometry for ${id}`);
    const geometry = { x: x as number, y: y as number, w: w as number, h: h as number };
    if (geometry.x < 0 || geometry.y < 0 || geometry.w < bounds.minW || geometry.w > bounds.maxW || geometry.h < bounds.minH || geometry.h > bounds.maxH || geometry.x + geometry.w > columns || !Number.isSafeInteger(geometry.y + geometry.h)) fail(`Out-of-bounds geometry for ${id}`);
    result.push({ i: id, ...geometry, ...bounds }); seen.add(id);
  }
  for (let a = 0; a < result.length; a++) for (let b = a + 1; b < result.length; b++) {
    const left = result[a], right = result[b];
    if (left.x < right.x + right.w && left.x + left.w > right.x && left.y < right.y + right.h && left.y + left.h > right.y) fail(`Layout collision between ${left.i} and ${right.i}`);
  }
  return result;
}
/** Pure projection of normalized widgets; no packing, rounding or legacy scaling. */
export function dashboardWidgetsToLayout(widgets: readonly DashboardWidget[], options: DashboardLayoutOptions = {}): Layout {
  context(widgets, options);
  return checkedLayout(widgets.map(widget => ({ i: widget.id, x: widget.position?.x, y: widget.position?.y, w: widget.size?.columns, h: widget.size?.rows })), widgets, options);
}
/** Atomically patches geometry by ID, retaining original order and all domain metadata. */
export function layoutToDashboardWidgets(layout: unknown, widgets: readonly DashboardWidget[], options: DashboardLayoutOptions = {}): DashboardWidget[] {
  const items = new Map(checkedLayout(layout, widgets, options).map(item => [item.i, item]));
  return widgets.map(widget => { const item = items.get(widget.id)!; return { ...widget, position: { x: item.x, y: item.y }, size: { columns: item.w, rows: item.h } }; });
}
