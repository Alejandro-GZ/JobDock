// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useUndoHistory } from "./use-undo-history";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("walks back and forward and drops the redo branch after a new change", () => {
  const { result } = renderHook(() => useUndoHistory<string>());
  act(() => { result.current.record("a"); result.current.record("b"); });
  let value: string | undefined;
  act(() => { value = result.current.undo("c"); });
  expect(value).toBe("b");
  act(() => { value = result.current.redo("b"); });
  expect(value).toBe("c");
  act(() => { result.current.undo("c"); result.current.record("b"); });
  expect(result.current.canRedo).toBe(false);
});
it("collapses quick changes of the same group only", () => {
  const { result } = renderHook(() => useUndoHistory<number>());
  act(() => { result.current.record(0, "title"); result.current.record(1, "title"); result.current.record(2, "color"); });
  vi.advanceTimersByTime(1500);
  act(() => result.current.record(3, "color"));
  const seen: Array<number | undefined> = [];
  act(() => { for (let index = 0; index < 4; index++) seen.push(result.current.undo(9)); });
  expect(seen).toEqual([3, 2, 0, undefined]);
  expect(result.current.canUndo).toBe(false);
});
