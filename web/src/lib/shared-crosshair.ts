import { useCallback, useSyncExternalStore } from "react";

/** The instant or step under the pointer, shared by every time-based chart on screen. */
export type SharedCrosshair = { owner: string; axis: "time" | "step"; value: number };
let current: SharedCrosshair | null = null;
const listeners = new Set<() => void>();

export function setSharedCrosshair(next: SharedCrosshair | null) {
  if (current?.owner === next?.owner && current?.axis === next?.axis && current?.value === next?.value) return;
  current = next;
  listeners.forEach(listener => listener());
}
export function clearSharedCrosshair(owner: string) { if (current?.owner === owner) setSharedCrosshair(null); }

function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
/** Value to mark on this chart, or null when it is the source or uses another axis. */
export function useSharedCrosshair(owner: string, axis: "time" | "step" | undefined) {
  const read = useCallback(() => current && current.owner !== owner && current.axis === axis ? current.value : null, [owner, axis]);
  return useSyncExternalStore(subscribe, read, () => null);
}
