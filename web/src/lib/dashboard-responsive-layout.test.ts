import { describe, expect, it } from "vitest";
import { collides } from "react-grid-layout";
import { dashboardBreakpoint, dashboardColumns, responsiveDashboardLayout } from "./dashboard-responsive-layout";
import { dashboardWidgetsToLayout } from "./dashboard-layout";
import type { DashboardWidget } from "./dashboard-widgets";

const widgets: DashboardWidget[] = [
  {id:"a",type:"kpi",grid_columns:12,position:{x:6,y:0},size:{columns:6,rows:2},sources:[]},
  {id:"b",type:"lineplot",grid_columns:12,position:{x:0,y:5},size:{columns:12,rows:6},sources:[]},
  {id:"c",type:"kpi",grid_columns:12,position:{x:0,y:0},size:{columns:3,rows:3},sources:[]},
];
describe("generated dashboard layouts",()=>{
  it("selects the four container breakpoints at their exact boundaries",()=>{
    expect([0,479,480,719,720,1199,1200].map(dashboardBreakpoint)).toEqual(["mobile","mobile","tablet","tablet","desktop","desktop","large"]);
  });
  it("keeps canonical desktop geometry and holes",()=>{
    for(const breakpoint of ["desktop","large"] as const) expect(responsiveDashboardLayout(widgets,breakpoint)).toEqual(dashboardWidgetsToLayout(widgets));
  });
  for(const breakpoint of ["tablet","mobile"] as const) it(`generates readable, deterministic ${breakpoint} geometry without changing saved widgets`,()=>{
    const before=structuredClone(widgets),layout=responsiveDashboardLayout(widgets,breakpoint);
    expect(widgets).toEqual(before);
    expect(layout).toEqual(responsiveDashboardLayout(widgets,breakpoint));
    expect(layout.map(item=>item.i)).toEqual(["c","a","b"]);
    for(const item of layout){
      expect(item.x).toBeGreaterThanOrEqual(0);
      expect(item.x+item.w).toBeLessThanOrEqual(dashboardColumns[breakpoint]);
      expect(item.h).toBeGreaterThanOrEqual(4);
      expect(layout.some(other=>other.i!==item.i&&collides(item,other))).toBe(false);
      if(breakpoint==="mobile") expect(item.w).toBe(1);
    }
  });
});
