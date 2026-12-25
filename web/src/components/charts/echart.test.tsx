// @vitest-environment jsdom
import { StrictMode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EChart } from "./echart";

const engine = vi.hoisted(() => ({ instances: [] as Array<{ on: ReturnType<typeof vi.fn>; setTheme: ReturnType<typeof vi.fn>; setOption: ReturnType<typeof vi.fn>; resize: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn>; showLoading: ReturnType<typeof vi.fn>; hideLoading: ReturnType<typeof vi.fn> }>, reduced: false, color: "white" }));
vi.mock("@/lib/charts/echarts-theme", () => ({ readJobDockEChartsTheme: () => ({ theme: { backgroundColor: engine.color }, loading: {} }) }));
vi.mock("@/lib/motion", () => ({ useMotionPreference: () => engine.reduced }));
vi.mock("@/lib/charts/echarts", () => ({ init: vi.fn(() => {
  const chart = { on: vi.fn(), setTheme: vi.fn(), setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn(), showLoading: vi.fn(), hideLoading: vi.fn() };
  engine.instances.push(chart);
  return chart;
}) }));
let width = 600;
let observers: Array<{ notify: () => void; disconnect: ReturnType<typeof vi.fn> }>;
beforeEach(() => {
  engine.instances.length = 0; engine.reduced = false; engine.color = "white"; width = 600; observers = [];
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(320);
  vi.stubGlobal("ResizeObserver", class {
    disconnect = vi.fn(); observe = vi.fn();
    constructor(notify: () => void) { observers.push({ notify, disconnect: this.disconnect }); }
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const option = { series: [{ type: "bar" as const, data: [1, 2] }] };

it("updates inherited themes in place and disconnects theme observation on unmount", async () => {
  const view = render(<EChart option={option} label="Samples"/>);
  const chart = engine.instances[0];
  engine.color = "black";
  await act(async () => { document.documentElement.classList.add("dark"); });
  expect(chart.setTheme).toHaveBeenLastCalledWith({ backgroundColor: "black" }, { silent: true });
  expect(engine.instances).toHaveLength(1);
  expect(chart.setOption).toHaveBeenCalledTimes(1);
  view.unmount();
  engine.color = "white";
  await act(async () => { document.documentElement.classList.remove("dark"); });
  expect(chart.setTheme).toHaveBeenCalledTimes(1);
});

it("updates complete options and loading without recreating the engine", () => {
  const view = render(<EChart option={option} label="Samples"/>);
  const chart = engine.instances[0];
  view.rerender(<EChart option={{ series: [] }} label="Samples" loading/>);
  expect(engine.instances).toHaveLength(1);
  expect(chart.setOption).toHaveBeenLastCalledWith({ series: [] }, { notMerge: true });
  expect(chart.showLoading).toHaveBeenLastCalledWith("default", { text: "Loading chart", showSpinner: true });
  expect(screen.getByRole("status").textContent).toBe("Loading chart");
  view.rerender(<EChart option={option} label="Samples"/>);
  expect(chart.hideLoading).toHaveBeenCalledTimes(2);
});

it("defers hidden initialization and uses the latest options when revealed", () => {
  width = 0;
  const view = render(<EChart option={option} label="Samples"/>);
  expect(engine.instances).toHaveLength(0);
  view.rerender(<EChart option={{ series: [] }} label="Samples"/>);
  width = 400; act(() => observers[0].notify());
  expect(engine.instances[0].setOption).toHaveBeenLastCalledWith({ series: [] }, { notMerge: true });
  act(() => observers[0].notify());
  expect(engine.instances[0].resize).toHaveBeenCalledOnce();
  view.unmount(); act(() => observers[0].notify());
  expect(engine.instances).toHaveLength(1);
  expect(observers[0].disconnect).toHaveBeenCalledOnce();
  expect(engine.instances[0].dispose).toHaveBeenCalledOnce();
});

it("disposes every StrictMode, theme and renderer instance exactly once", () => {
  const view = render(<StrictMode><EChart option={option} label="Samples"/></StrictMode>);
  expect(engine.instances).toHaveLength(2);
  view.rerender(<StrictMode><EChart option={option} label="Samples" theme="dark"/></StrictMode>);
  view.rerender(<StrictMode><EChart option={option} label="Samples" theme="dark" renderer="canvas"/></StrictMode>);
  expect(engine.instances).toHaveLength(4);
  view.unmount();
  for (const chart of engine.instances) expect(chart.dispose).toHaveBeenCalledOnce();
  for (const observer of observers) expect(observer.disconnect).toHaveBeenCalledOnce();
});

it("reacts to reduced motion without mutating options or leaving an animated spinner", () => {
  const animated = { animation: true, series: [{ type: "bar" as const, animation: true, data: [1] }] };
  const view = render(<EChart option={animated} label="Samples" loading/>);
  engine.reduced = true;
  view.rerender(<EChart option={animated} label="Samples" loading/>);
  const chart = engine.instances[0];
  expect(chart.setOption.mock.lastCall?.[0]).toMatchObject({ animation: false, series: [{ animation: false }] });
  expect(chart.showLoading).toHaveBeenLastCalledWith("default", { text: "Loading chart", showSpinner: false });
  expect(animated.animation).toBe(true); expect(animated.series[0].animation).toBe(true);
  engine.reduced = false;
  view.rerender(<EChart option={animated} label="Samples" loading/>);
  expect(chart.setOption.mock.lastCall?.[0]).toEqual(animated);
});

it("delivers clicks to the latest callback without rebuilding the instance", () => {
  const first = vi.fn(), next = vi.fn();
  const view = render(<EChart option={option} label="Samples" onClick={first}/>);
  const chart = engine.instances[0];
  const event = { value: [1, 2, 7, 0] };
  act(() => chart.on.mock.calls[0][1](event));
  expect(first).toHaveBeenCalledWith(event);
  view.rerender(<EChart option={option} label="Samples" onClick={next}/>);
  act(() => chart.on.mock.calls[0][1](event));
  expect(next).toHaveBeenCalledWith(event); expect(chart.on).toHaveBeenCalledOnce();
});
