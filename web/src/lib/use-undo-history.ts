import { useCallback, useRef, useState } from "react";

const limit = 100, coalesceWindow = 1000;

/**
 * Snapshots for undo and redo. `record` is called with the state *before* a change;
 * changes sharing a `group` within a second (typing a title, dragging a slider)
 * collapse into one step.
 */
export function useUndoHistory<T>() {
  const past = useRef<T[]>([]), future = useRef<T[]>([]), last = useRef<{ group?: string; at: number }>({ at: 0 });
  const [available, setAvailable] = useState({ undo: false, redo: false });
  const sync = useCallback(() => setAvailable(current => {
    const next = { undo: past.current.length > 0, redo: future.current.length > 0 };
    return current.undo === next.undo && current.redo === next.redo ? current : next;
  }), []);
  const record = useCallback((before: T, group?: string) => {
    const now = Date.now(), same = group !== undefined && last.current.group === group && now - last.current.at < coalesceWindow && past.current.length > 0;
    last.current = { group, at: now };
    if (!same) past.current = [...past.current.slice(1 - limit), before];
    future.current = [];
    sync();
  }, [sync]);
  const step = useCallback((from: typeof past, to: typeof past, present: T): T | undefined => {
    const target = from.current.at(-1);
    if (target === undefined) return undefined;
    from.current = from.current.slice(0, -1);
    to.current = [...to.current, present];
    last.current = { at: 0 };
    sync();
    return target;
  }, [sync]);
  const undo = useCallback((present: T) => step(past, future, present), [step]);
  const redo = useCallback((present: T) => step(future, past, present), [step]);
  const clear = useCallback(() => { past.current = []; future.current = []; last.current = { at: 0 }; sync(); }, [sync]);
  return { record, undo, redo, clear, canUndo: available.undo, canRedo: available.redo };
}
