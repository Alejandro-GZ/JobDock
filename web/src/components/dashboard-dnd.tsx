import { useId, type ComponentProps, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type Announcements, type CollisionDetection, type DragMoveEvent, type DragOverEvent, type KeyboardCoordinateGetter, type Modifier } from "@dnd-kit/core";
import { Eraser, Palette } from "lucide-react";
import { dashboardPalettes } from "@/lib/dashboard-palettes";
import { widgetCatalog, type DashboardWidgetType } from "@/lib/dashboard-widgets";
import { widgetIcons } from "@/lib/widget-icons";
import { cn } from "@/lib/utils";

/**
 * Drags that start outside the grid: new widgets from the library and colors from the
 * inspector. Tiles already on the canvas are moved and resized by React Grid Layout.
 */
export type AppearanceDrag = { kind: "dashboard" | "palette" | "color" | "clear"; value: string };
export type DashboardDrag = { kind: "widget"; type: DashboardWidgetType } | AppearanceDrag;
export type DropTarget = { widgetID?: string; seriesKey?: string };
type Point = { x: number; y: number };

/** New widgets and dashboard palettes land on the canvas; colors land on a widget or one of its series. */
const accepts = (drag: DashboardDrag, target: DropTarget) => (drag.kind === "widget" || drag.kind === "dashboard") === !target.widgetID;
const inside = (rect: { left: number; right: number; top: number; bottom: number }, { x, y }: Point) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;

/** Enter keeps meaning "click": add the widget or apply the color without dragging. */
const keyboardCodes = { start: ["Space"], end: ["Space", "Enter"], cancel: ["Escape"] };
const instructions = "Press Enter to apply it directly. To drag it, press Space, move with the arrow keys, press Space again to drop, or Escape to cancel.";
const keyboardStep = 48;

/** Arrows walk the canvas for a new widget, and jump between targets for a color. */
const keyboardCoordinates: KeyboardCoordinateGetter = (event, { currentCoordinates, context }) => {
  const direction = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[event.code];
  const drag = context.active?.data.current as DashboardDrag | undefined;
  if (!direction || !drag) return;
  event.preventDefault();
  const [dx, dy] = direction, rects = context.droppableContainers.getEnabled().filter(item => accepts(drag, item.data.current as DropTarget)).flatMap(item => context.droppableRects.get(item.id) ?? []);
  if (drag.kind === "widget" || drag.kind === "dashboard") {
    const canvas = rects[0];
    if (!canvas) return;
    // Only sideways: a vertical jump would scroll the list the drag started from.
    if (!inside(canvas, currentCoordinates)) return dx ? { x: dx > 0 ? canvas.left + 16 : canvas.right - keyboardStep, y: currentCoordinates.y } : undefined;
    return { x: Math.min(canvas.right - 8, Math.max(canvas.left + 8, currentCoordinates.x + dx * keyboardStep)), y: currentCoordinates.y + dy * keyboardStep };
  }
  const distance = (point: Point) => { const x = point.x - currentCoordinates.x, y = point.y - currentCoordinates.y, along = x * dx + y * dy; return along > 4 ? along + 2 * Math.abs(x * dy + y * dx) : Infinity; };
  const centers = rects.map(rect => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })).filter(point => distance(point) < Infinity);
  return centers.sort((a, b) => distance(a) - distance(b))[0];
};
/** Puts the chip beside the pointer rather than where the dragged button was. */
const besidePointer: Modifier = ({ activatorEvent, draggingNodeRect, transform }) => {
  const start = pointOf(activatorEvent);
  return start && draggingNodeRect ? { ...transform, x: transform.x + start.x - draggingNodeRect.left + 12, y: transform.y + start.y - draggingNodeRect.top + 12 } : transform;
};
function pointOf(event: Event | null): Point | undefined {
  const source = event && "touches" in event ? (event as TouchEvent).touches[0] : event as MouseEvent | null;
  return source && typeof source.clientX === "number" ? { x: source.clientX, y: source.clientY } : undefined;
}

export type DashboardDragHandlers = {
  onStart: (drag: DashboardDrag) => void;
  /** `point` is in viewport coordinates; `target` is undefined outside every accepting area. */
  onMove: (drag: DashboardDrag, target: DropTarget | undefined, point: Point) => void;
  onDrop: (drag: DashboardDrag, target: DropTarget | undefined) => void;
  onCancel: () => void;
};
export function DashboardDnd({ drag, children, onStart, onMove, onDrop, onCancel }: DashboardDragHandlers & { drag?: DashboardDrag; children: ReactNode }) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { keyboardCodes, coordinateGetter: keyboardCoordinates }),
  );
  // A single keyboard step changes the area only after its move event, so both are needed.
  const moved = ({ active, over, collisions: hits }: DragMoveEvent | DragOverEvent) => onMove(active.data.current as DashboardDrag, over?.data.current as DropTarget | undefined, hits?.[0]?.data?.point as Point | undefined ?? { x: 0, y: 0 });
  return <DndContext sensors={sensors} collisionDetection={collisions} accessibility={{ announcements, screenReaderInstructions: { draggable: instructions } }}
    onDragStart={({ active }) => onStart(active.data.current as DashboardDrag)}
    onDragMove={moved} onDragOver={moved}
    onDragEnd={({ active, over }) => onDrop(active.data.current as DashboardDrag, over?.data.current as DropTarget | undefined)}
    onDragCancel={onCancel}>
    {children}
    {createPortal(<DragOverlay dropAnimation={null} modifiers={[besidePointer]} zIndex={100}>{drag && <DragChip drag={drag}/>}</DragOverlay>, document.body)}
  </DndContext>;
}
const collisions: CollisionDetection = ({ active, collisionRect, droppableContainers, droppableRects, pointerCoordinates }) => {
  const drag = active.data.current as DashboardDrag, point = pointerCoordinates ?? { x: collisionRect.left, y: collisionRect.top };
  const area = (id: string | number) => { const rect = droppableRects.get(id)!; return rect.width * rect.height; };
  return droppableContainers.filter(item => { const rect = droppableRects.get(item.id); return rect && accepts(drag, item.data.current as DropTarget) && inside(rect, point); })
    .sort((a, b) => area(a.id) - area(b.id)).map(container => ({ id: container.id, data: { droppableContainer: container, value: 1, point } }));
};
const announcements: Announcements = {
  onDragStart: ({ active }) => `Picked up ${dragLabel(active.data.current as DashboardDrag)}.`,
  onDragOver: ({ active, over }) => over ? `${dragLabel(active.data.current as DashboardDrag)} is over ${over.data.current?.label ?? "the dashboard"}.` : "Not over a drop area.",
  onDragEnd: ({ active, over }) => over ? `${dragLabel(active.data.current as DashboardDrag)} was dropped on ${over.data.current?.label ?? "the dashboard"}.` : "Dropped outside; nothing changed.",
  onDragCancel: () => "Drag cancelled.",
};
function dragLabel(drag: DashboardDrag) {
  if (drag.kind === "widget") return widgetCatalog.find(item => item.type === drag.type)?.label ?? drag.type;
  if (drag.kind === "clear") return "Remove color";
  return drag.kind === "color" ? `Color ${drag.value}` : `${dashboardPalettes.find(item => item.id === drag.value)?.name ?? drag.value} palette`;
}

/** A button that can also be picked up with the mouse, a long press or Space. */
export function DragSource({ drag, disabled, className, ...props }: { drag: DashboardDrag } & ComponentProps<"button">) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: useId(), data: drag, disabled });
  return <button type="button" ref={setNodeRef} data-drag-source={drag.kind} aria-describedby={attributes["aria-describedby"]} disabled={disabled} className={cn("cursor-grab touch-manipulation select-none active:cursor-grabbing", className)} {...props} {...listeners}/>;
}
/** `label` is read out while something is dragged over the area. */
export function useDropTarget(target: DropTarget, label: string) {
  return useDroppable({ id: target.seriesKey ? `series:${target.widgetID}:${target.seriesKey}` : target.widgetID ? `widget:${target.widgetID}` : "canvas", data: { ...target, label } }).setNodeRef;
}

function DragChip({ drag }: { drag: DashboardDrag }) {
  const Icon = drag.kind === "widget" ? widgetIcons[drag.type] : drag.kind === "clear" ? Eraser : Palette;
  const colors = drag.kind === "color" ? [drag.value] : dashboardPalettes.find(item => item.id === (drag.kind === "widget" ? "" : drag.value))?.colors;
  return <div data-drag-chip className="flex w-max max-w-56 items-center gap-2 rounded-md border bg-popover px-2.5 py-1.5 text-xs font-medium text-popover-foreground shadow-lg">
    <Icon className="size-4 shrink-0 text-primary" aria-hidden/><span className="truncate">{dragLabel(drag)}</span>
    {colors && <span className="flex h-3 w-10 shrink-0 overflow-hidden rounded-sm">{colors.map(color => <i key={color} className="flex-1" style={{ background: color }}/>)}</span>}
  </div>;
}
