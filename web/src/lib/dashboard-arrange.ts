import type { Layout, LayoutItem } from "react-grid-layout";
import { dashboardWidgetsToLayout, layoutToDashboardWidgets } from "./dashboard-layout";
import type { DashboardWidget } from "./dashboard-widgets";

const columns = 12;
type Box = Pick<LayoutItem, "x" | "y" | "w" | "h">;

export function boxesOverlap(a: Box, b: Box) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
const free = (box: Box, others: readonly Box[]) => others.every(other => !boxesOverlap(box, other));

/**
 * Resolves one move or resize against the layout captured when the gesture began.
 *
 * The active tile always wins its cells. When a tile is moved, a neighbour it
 * lands on takes the vacated space if it fits there (swap); any other collided tile
 * is pushed down just far enough. Every other tile, and every intentional hole,
 * stays put. Because it always starts from `origin`, dragging across the board and
 * back again leaves no trace.
 */
export function arrangeDashboardLayout(origin: Layout, active: { i: string } & Box, swap = true): LayoutItem[] {
  const source = origin.find(item => item.i === active.i);
  if (!source) return origin.map(item => ({ ...item }));
  const w = clamp(Math.round(active.w), source.minW ?? 1, Math.min(columns, source.maxW ?? columns));
  const h = clamp(Math.round(active.h), source.minH ?? 1, source.maxH ?? 12);
  const target: LayoutItem = { ...source, w, h, x: clamp(Math.round(active.x), 0, columns - w), y: Math.max(0, Math.round(active.y)) };
  const others = origin.filter(item => item.i !== active.i).map(item => ({ ...item }));
  // `fixed` tiles are final; `resting` ones have not moved and may still be pushed.
  const fixed: LayoutItem[] = [target];
  let resting = others.filter(item => !boxesOverlap(item, target));
  const displaced = others.filter(item => boxesOverlap(item, target)).sort(byPosition);
  const waiting: LayoutItem[] = [];
  for (const item of displaced) {
    const slot = swap && target.w === source.w && target.h === source.h ? swapSlot(item, source, target, [...fixed, ...resting]) : undefined;
    if (slot) fixed.push({ ...item, ...slot });
    else waiting.push(item);
  }
  // Push the rest down in reading order. Each tile is placed exactly once, below any
  // final tile it meets, and the resting tiles it lands on join the queue: this ends.
  while (waiting.length) {
    waiting.sort(byPosition);
    const placed = { ...waiting.shift()! };
    for (let blocker = overlapWith(placed, fixed); blocker; blocker = overlapWith(placed, fixed)) placed.y = blocker.y + blocker.h;
    waiting.push(...resting.filter(item => boxesOverlap(item, placed)));
    resting = resting.filter(item => !boxesOverlap(item, placed));
    fixed.push(placed);
  }
  const byID = new Map([...fixed, ...resting].map(item => [item.i, item]));
  return origin.map(item => byID.get(item.i)!);
}

/** Space the moved tile left behind: its old corner, or the same row/column edge. */
function swapSlot(item: LayoutItem, source: Box, target: Box, settled: readonly Box[]): Pick<Box, "x" | "y"> | undefined {
  const candidates = [
    { x: source.x, y: source.y },
    // Sideways moves keep the neighbour on its own row, sliding past the active tile.
    { x: target.x > source.x ? target.x - item.w : target.x + target.w, y: item.y },
    // Vertical moves keep the neighbour in its own column.
    { x: item.x, y: target.y > source.y ? target.y - item.h : target.y + target.h },
  ];
  if (target.y !== source.y && target.x === source.x) candidates.unshift(candidates.pop()!);
  return candidates.find(slot => slot.x >= 0 && slot.y >= 0 && slot.x + item.w <= columns
    && reuses({ ...item, ...slot }, source) && free({ ...item, ...slot }, settled));
}
const reuses = (box: Box, source: Box) => boxesOverlap(box, source);

function overlapWith(item: Box, others: readonly Box[]) { return others.find(other => boxesOverlap(item, other)); }
function byPosition(a: Box, b: Box) { return a.y - b.y || a.x - b.x; }
function clamp(value: number, min: number, max: number) { return Math.max(min, Math.min(max, value)); }

/** Applies `arrangeDashboardLayout` to widgets, keeping every non-geometric field. */
export function arrangeDashboardWidgets(widgets: DashboardWidget[], id: string, change: Partial<Box>, swap = true): DashboardWidget[] {
  const layout = dashboardWidgetsToLayout(widgets), item = layout.find(candidate => candidate.i === id);
  if (!item) return widgets;
  return layoutToDashboardWidgets(arrangeDashboardLayout(layout, { ...item, ...change }, swap), widgets);
}

/** First hole, in reading order, that fits a new tile without moving any other. */
export function firstFreeSlot(widgets: readonly DashboardWidget[], size: { columns: number; rows: number }) {
  const taken = widgets.map(widget => ({ x: widget.position.x, y: widget.position.y, w: widget.size.columns, h: widget.size.rows }));
  for (let y = 0; ; y++) for (let x = 0; x <= columns - size.columns; x++)
    if (free({ x, y, w: size.columns, h: size.rows }, taken)) return { x, y };
}

/** Adds a widget, optionally on top of a cell: whatever is there makes room for it. */
export function insertDashboardWidget(widgets: DashboardWidget[], widget: DashboardWidget, at?: { x: number; y: number }): DashboardWidget[] {
  const placed = [...widgets, { ...widget, position: { x: 0, y: bottomOf(widgets) } }];
  return arrangeDashboardWidgets(placed, widget.id, at ?? firstFreeSlot(widgets, widget.size), false);
}

/** Copies a widget next to the original, in the nearest hole that fits. */
export function duplicateDashboardWidget(widgets: DashboardWidget[], id: string, copyID: string): DashboardWidget[] {
  const original = widgets.find(widget => widget.id === id);
  if (!original) return widgets;
  const copy = { ...structuredClone(original), id: copyID };
  const beside = { x: original.position.x + original.size.columns, y: original.position.y };
  const taken = widgets.map(widget => ({ x: widget.position.x, y: widget.position.y, w: widget.size.columns, h: widget.size.rows }));
  const fits = beside.x + copy.size.columns <= columns && free({ ...beside, w: copy.size.columns, h: copy.size.rows }, taken);
  return insertDashboardWidget(widgets, copy, fits ? beside : { x: original.position.x, y: original.position.y + original.size.rows });
}

function bottomOf(widgets: readonly DashboardWidget[]) { return widgets.reduce((bottom, widget) => Math.max(bottom, widget.position.y + widget.size.rows), 0); }

/** Closes vertical gaps on request; never applied behind the user's back. */
export function tidyDashboardWidgets(widgets: DashboardWidget[]): DashboardWidget[] {
  const placed: LayoutItem[] = [];
  for (const item of [...dashboardWidgetsToLayout(widgets)].sort(byPosition)) {
    let y = item.y;
    while (y > 0 && free({ ...item, y: y - 1 }, placed)) y--;
    placed.push({ ...item, y });
  }
  return layoutToDashboardWidgets(widgets.map(widget => placed.find(item => item.i === widget.id)!), widgets);
}
