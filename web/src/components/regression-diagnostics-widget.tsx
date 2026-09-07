import {useQuery} from "@tanstack/react-query";
import {api} from "@/api";
import type {DashboardWidget} from "@/lib/dashboard-widgets";
import {regressionChart} from "@/lib/charts/adapters";
import {chartResult} from "@/lib/charts/model";
import {ChartState} from "./charts/chart-state";
import {RegressionChart} from "./charts/regression-chart";
const defaultColors=["#2563eb","#dc2626","#16a34a","#9333ea","#ea580c","#0891b2"];

export function RegressionDiagnosticsWidget({jobID,attemptID,widget,colors=defaultColors}:{jobID:string;attemptID:string;widget:DashboardWidget;colors?:readonly string[]}){
  const source=widget.sources.find(item=>item.kind==="table");
  const query=useQuery({queryKey:["job-table",jobID,attemptID,source?.name,"regression-diagnostics"],queryFn:()=>api.table(jobID,attemptID,source!.name,"limit=500"),enabled:!!source,staleTime:10_000});
  const result=chartResult(query,regressionChart(query.data,{residual:widget.type==="residual_plot",basis:widget.residual_x_axis??"prediction"},colors),"No regression observations.");
  return <ChartState result={result}>{model=><RegressionChart model={model}/>}</ChartState>;
}
