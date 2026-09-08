import { expect, it } from "vitest";
import { chartAxis, jobDockChartTheme } from "./model";
import { prepareSimpleChart, type SimpleChartModel } from "./simple";

const model: SimpleChartModel = { title: "Latency", unit: "ms", colors: [], theme: jobDockChartTheme, axes: { x: chartAxis("Step"), y: chartAxis("Latency", "ms") }, tooltip: { format: point => `${point.y} ms` }, legend: { visible: true, items: [] }, series: [
  { id: "unsafe/id", title: "A", color: "", unit: "ms", points: [{x:2,y:3},{x:0,y:0},{x:1,y:NaN},{x:2,y:4}] },
  { id: "B", title: "B", color: "", unit: "ms", points: [{x:1,y:-2},{x:Infinity,y:1}] },
] };
it("aligns independent series without inventing zeros and retains signed values", () => {
  const prepared = prepareSimpleChart(model);
  expect(prepared.rows).toEqual([{x:0,s0:0,s1:null},{x:1,s0:null,s1:-2},{x:2,s0:4,s1:null}]);
  expect(prepared.series[0].key).toBe("s0");
  expect(prepared.series[0].points.filter(point => point.x === 2)).toHaveLength(2);
  expect(prepared.series[0].color).toBe("var(--chart-1)");
  expect(model.series[0].points).toHaveLength(4);
});
it("detects empty/nonfinite data and incompatible units", () => {
  expect(prepareSimpleChart({...model,series:[]}).empty).toBe(true);
  expect(prepareSimpleChart({...model,series:[{...model.series[0],points:[{x:0,y:Infinity}]}]}).empty).toBe(true);
  expect(prepareSimpleChart({...model,series:[model.series[0],{...model.series[1],unit:"%"}]}).mixedUnits).toBe(true);
  expect(prepareSimpleChart(model).mixedUnits).toBe(false);
});
