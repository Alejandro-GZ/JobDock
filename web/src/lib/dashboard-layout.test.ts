import { expect, it } from "vitest";
import type { DashboardWidget } from "./dashboard-widgets";
import { dashboardWidgetsToLayout, layoutToDashboardWidgets, DashboardLayoutError } from "./dashboard-layout";
const widgets: DashboardWidget[] = [
  { id: "a", type: "kpi", grid_columns: 12, title: "Accuracy", sources: [{kind:"metric",name:"accuracy"}], position:{x:0,y:2}, size:{columns:3,rows:2}, appearance:{schema_version:1,accent_color:"#123456"}, show_delta:true },
  { id: "b", type: "data_grid", grid_columns: 12, sources: [{kind:"table",name:"results"}], position:{x:6,y:7}, size:{columns:4,rows:3}, table_columns:["score"], table_sort_by:"score", table_page_size:50 },
];
const options = { constraints: {a:{minW:2,maxW:5,minH:2,maxH:4}} };
it("roundtrips JSON without losing metadata, gaps, order, constraints or mutating inputs", () => {
  const before = structuredClone(widgets), layout = dashboardWidgetsToLayout(widgets, options), copy = JSON.parse(JSON.stringify(layout));
  expect(layout[0]).toMatchObject({i:"a",x:0,y:2,w:3,h:2,minW:2,maxW:5,minH:2,maxH:4});
  copy.reverse();
  const restored = layoutToDashboardWidgets(copy, widgets, options);
  expect(restored).toEqual(widgets); expect(widgets).toEqual(before);
  expect(dashboardWidgetsToLayout(restored, options)).toEqual(layout);
  expect(restored[0]).not.toBe(widgets[0]); expect(restored[0].position).not.toBe(widgets[0].position);
});
it("applies moved/resized geometry by ID and discards engine and forged policy fields", () => {
  const layout = dashboardWidgetsToLayout(widgets, options).map(v=>({...v}));
  Object.assign(layout[0], {x:1,y:3,w:5,h:4,minW:99,maxW:99,static:true,moved:true});
  const result = layoutToDashboardWidgets(layout, widgets, options);
  expect(result[0]).toEqual({...widgets[0],position:{x:1,y:3},size:{columns:5,rows:4}});
  expect(dashboardWidgetsToLayout(result, options)[0]).toMatchObject({minW:2,maxW:5});
});
it.each([null, {}, [null], [null, {}], [1, 2], [], [{i:"a",x:0,y:0,w:2,h:2}], [{i:"a",x:0,y:0,w:2,h:2},{i:"a",x:4,y:0,w:2,h:2}], [{i:"a",x:0,y:0,w:2,h:2},{i:"unknown",x:4,y:0,w:2,h:2}]].map(input => ({input})))("rejects incomplete or invalid identities atomically: %j", ({input}) => {
  const before = structuredClone(widgets); expect(()=>layoutToDashboardWidgets(input,widgets)).toThrow(DashboardLayoutError); expect(widgets).toEqual(before);
});
it.each([{x:-1},{y:-1},{w:0},{h:13},{x:.5},{y:Infinity},{w:NaN},{x:11,w:2},{y:Number.MAX_SAFE_INTEGER},{x:"2"}])("rejects unsafe geometry: %j", geometry => {
  const layout=dashboardWidgetsToLayout(widgets).map(v=>({...v})); Object.assign(layout[0],geometry);
  expect(()=>layoutToDashboardWidgets(layout,widgets)).toThrow(DashboardLayoutError);
});
it("rejects collisions in both directions while allowing touching edges", () => {
  const overlapping=widgets.map(w=>({...w,position:{x:0,y:0}}));
  expect(()=>dashboardWidgetsToLayout(overlapping)).toThrow(/collision/);
  const layout=dashboardWidgetsToLayout(widgets).map(v=>({...v})); Object.assign(layout[1],{x:2,y:2});
  expect(()=>layoutToDashboardWidgets(layout,widgets)).toThrow(/collision/);
  layout[1].x=3; expect(layoutToDashboardWidgets(layout,widgets)).toHaveLength(2);
});
it("rejects dimensions outside trusted limits even when a layout relaxes its own constraints", () => {
  const layout=dashboardWidgetsToLayout(widgets).map(v=>({...v})); Object.assign(layout[0],{w:6,maxW:12});
  expect(()=>layoutToDashboardWidgets(layout,widgets,options)).toThrow(/bounds/);
  expect(()=>dashboardWidgetsToLayout(widgets,{constraints:{a:{minW:5,maxW:2}}})).toThrow(/constraints/);
  expect(()=>dashboardWidgetsToLayout(widgets,{constraints:{missing:{maxW:3}}})).toThrow(/Unknown/);
});
it("requires explicit canonical grids and unique widget IDs", () => {
  for(const grid_columns of [undefined,4] as const) expect(()=>dashboardWidgetsToLayout([{...widgets[0],grid_columns}])).toThrow(/normalized/);
  expect(()=>dashboardWidgetsToLayout([widgets[0],widgets[0]])).toThrow(/unique/);
  expect(()=>dashboardWidgetsToLayout([{...widgets[0],id:""}])).toThrow(/unique/);
});
it("supports empty dashboards and separate narrower layouts without rescaling", () => {
  expect(dashboardWidgetsToLayout([])).toEqual([]); expect(layoutToDashboardWidgets([],[])).toEqual([]);
  const mobile=dashboardWidgetsToLayout(widgets).map((v,i)=>({...v,x:0,y:i*5}));
  const result=layoutToDashboardWidgets(mobile,widgets,{columns:6});
  expect(dashboardWidgetsToLayout(result,{columns:6})[1]).toMatchObject({x:0,y:5,w:4,maxW:6});
  expect(widgets[1].position.x).toBe(6);
  expect(()=>dashboardWidgetsToLayout(widgets,{columns:6})).toThrow(/bounds/);
  expect(()=>dashboardWidgetsToLayout(widgets,{columns:0})).toThrow(/Columns/);
});
