// @vitest-environment jsdom
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {fireEvent,render,screen,waitFor} from "@testing-library/react";
import {beforeEach,describe,expect,it,vi} from "vitest";
import {api} from "@/api";
import {DataGridWidget} from "@/components/data-grid-widget";
import {EvaluationCurveWidget} from "@/components/evaluation-curve-widget";
import {EChart} from "@/components/charts/echart";
import {ProjectionScatterWidget} from "@/components/projection-scatter-widget";
import {RegressionDiagnosticsWidget} from "@/components/regression-diagnostics-widget";
import {TabularChartWidget} from "@/components/tabular-chart-widget";
import type {DashboardWidget} from "@/lib/dashboard-widgets";
import type {TablePage} from "@/types";

vi.mock("@/api",()=>({api:{table:vi.fn()}}));
vi.mock("@/components/charts/echart",()=>({EChart:vi.fn(({label}:{label:string})=><div role="img" aria-label={label}/>)}));

const page:TablePage={
  attempt_id:"attempt",
  name:"observations",
  subtype:"table",
  columns:[{name:"label",type:"string"},{name:"x",type:"number"},{name:"y",type:"number"},{name:"size",type:"number"}],
  items:[{cursor:1,timestamp:"2026-08-24T12:00:00Z",values:{label:"candidate",x:.2,y:.8,size:4}}],
  total:1,
};

function view(component:React.ReactNode){
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  return render(<QueryClientProvider client={client}>{component}</QueryClientProvider>);
}

describe("tabular observability widgets",()=>{
  beforeEach(()=>vi.clearAllMocks());
  it("renders a bounded data grid with typed columns",async()=>{
    vi.mocked(api.table).mockResolvedValueOnce(page);
    const widget:DashboardWidget={id:"grid",type:"data_grid",size:{columns:6,rows:4},position:{x:0,y:0},sources:[{kind:"table",name:"observations"}]};
    view(<DataGridWidget jobID="job" attemptID="attempt" widget={widget} onUpdate={()=>{}}/>);
    expect(await screen.findByRole("table", { name: "observations data grid" })).toBeTruthy();
    expect(screen.getByText("candidate")).toBeTruthy();
    expect(api.table).toHaveBeenCalledWith("job","attempt","observations",expect.stringContaining("limit=50"));
  });

  it("passes reported ROC points to the engine with bounded API queries",async()=>{
    vi.mocked(api.table).mockResolvedValueOnce({...page,name:"roc",subtype:"roc",columns:[{name:"fpr",type:"number"},{name:"tpr",type:"number"},{name:"threshold",type:"number",nullable:true}],items:[{cursor:1,timestamp:"2026-08-24T12:00:00Z",values:{fpr:.2,tpr:.8,threshold:.6}}]});
    const widget:DashboardWidget={id:"roc",type:"roc_curve",size:{columns:6,rows:4},position:{x:0,y:0},sources:[{kind:"table",name:"roc"}]};
    view(<EvaluationCurveWidget jobID="job" attemptID="attempt" widget={widget}/>);
    expect(await screen.findByRole("img", { name: "ROC curve" })).toBeTruthy();
    expect(vi.mocked(EChart).mock.lastCall?.[0].option).toMatchObject({ xAxis:{name:"False-positive rate"}, series:[{data:[[.2,.8]]},{markLine:{silent:true}}] });
    expect(api.table).toHaveBeenCalledWith("job","attempt","roc","limit=500");
  });

  it("renders bubble dimensions from one bounded table response",async()=>{
    vi.mocked(api.table).mockResolvedValueOnce(page);
    const widget:DashboardWidget={id:"bubble",type:"bubble_chart",size:{columns:6,rows:4},position:{x:0,y:0},sources:[{kind:"table",name:"observations"}],table_columns:["x","y","size","label"]};
    view(<TabularChartWidget jobID="job" attemptID="attempt" widget={widget} onUpdate={()=>{}}/>);
    expect(await screen.findByLabelText("Bubble Chart")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Bubble Chart settings"}));
    expect(screen.getByLabelText("Color or group")).toBeTruthy();
    expect(api.table).toHaveBeenCalledTimes(1);
  });

  it("provides a shared mini-toolbar and an explicit legend for pie and donut charts",async()=>{
    vi.mocked(api.table).mockResolvedValue({...page,columns:[{name:"label",type:"string"},{name:"value",type:"number"}],items:[{cursor:1,timestamp:"2026-08-24T12:00:00Z",values:{label:"Train",value:75}},{cursor:2,timestamp:"2026-08-24T12:00:01Z",values:{label:"Validation",value:25}}]});
    const widget:DashboardWidget={id:"donut",type:"donut_chart",size:{columns:5,rows:3},position:{x:0,y:0},sources:[{kind:"table",name:"observations"}],table_columns:["label","value"]};
    view(<TabularChartWidget jobID="job" attemptID="attempt" widget={widget} onUpdate={()=>{}}/>);
    expect(await screen.findByLabelText("Donut Chart")).toBeTruthy();
    const toolbar=document.querySelector<HTMLElement>("[data-widget-toolbar]");
    expect(toolbar?.className).toContain("bottom-1");
    fireEvent.click(screen.getByRole("button",{name:"Donut Chart legend"}));
    expect(screen.getByText("Train")).toBeTruthy();
    expect(screen.getByText("75 · 75.0%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Donut Chart settings"}));
    expect(screen.getByLabelText("Category limit")).toBeTruthy();
  });

  it("keeps embedding scatter geometry square inside a wide tile",async()=>{
    vi.mocked(api.table).mockResolvedValueOnce({...page,subtype:"projection",items:[{cursor:1,timestamp:"2026-08-24T12:00:00Z",values:{sample_id:"a",x:0,y:0,label:"A"}},{cursor:2,timestamp:"2026-08-24T12:00:01Z",values:{sample_id:"b",x:1,y:1,label:"B"}}]});
    const bounds=vi.spyOn(HTMLElement.prototype,"getBoundingClientRect").mockReturnValue({width:900,height:240,top:0,left:0,right:900,bottom:240,x:0,y:0,toJSON:()=>({})});
    vi.stubGlobal("ResizeObserver",class{constructor(private callback:ResizeObserverCallback){}observe(){this.callback([],this as unknown as ResizeObserver)}disconnect(){}unobserve(){}});
    const widget:DashboardWidget={id:"projection",type:"embedding_scatter",size:{columns:12,rows:3},position:{x:0,y:0},sources:[{kind:"table",name:"observations"}]};
    view(<ProjectionScatterWidget jobID="job" attemptID="attempt" widget={widget} onUpdate={()=>{}}/>);
    const plot=await screen.findByRole("img",{name:"Embedding scatter with 2 points"});
    await waitFor(()=>expect(plot.getAttribute("width")).toBe("900"));
    expect(plot.getAttribute("height")).toBe("240");expect(plot.getAttribute("data-plot-size")).toBe("164x164");expect(plot.hasAttribute("preserveAspectRatio")).toBe(false);
    bounds.mockRestore();vi.unstubAllGlobals();
  });

  it("preserves equal axes for prediction scatter in a wide tile",async()=>{
    vi.mocked(api.table).mockResolvedValueOnce({...page,subtype:"regression_diagnostics",columns:[{name:"actual",type:"number",unit:"score"},{name:"prediction",type:"number",unit:"score"}],items:[{cursor:1,timestamp:"2026-08-24T12:00:00Z",values:{actual:0,prediction:.1}},{cursor:2,timestamp:"2026-08-24T12:00:01Z",values:{actual:1,prediction:.9}}]});
    const bounds=vi.spyOn(HTMLElement.prototype,"getBoundingClientRect").mockReturnValue({width:900,height:240,top:0,left:0,right:900,bottom:240,x:0,y:0,toJSON:()=>({})});
    vi.stubGlobal("ResizeObserver",class{constructor(private callback:ResizeObserverCallback){}observe(){this.callback([],this as unknown as ResizeObserver)}disconnect(){}unobserve(){}});
    const widget:DashboardWidget={id:"regression",type:"prediction_vs_actual",size:{columns:12,rows:3},position:{x:0,y:0},sources:[{kind:"table",name:"observations"}]};
    view(<RegressionDiagnosticsWidget jobID="job" attemptID="attempt" widget={widget}/>);
    const plot=await screen.findByRole("img",{name:"Prediction versus actual scatter with 2 points"});
    await waitFor(()=>expect(plot.getAttribute("width")).toBe("900"));
    expect(plot.getAttribute("height")).toBe("240");expect(plot.getAttribute("data-plot-size")).toBe("168x168");expect(plot.hasAttribute("preserveAspectRatio")).toBe(false);
    bounds.mockRestore();vi.unstubAllGlobals();
  });
});
