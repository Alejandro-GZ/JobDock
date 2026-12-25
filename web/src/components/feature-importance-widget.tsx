import {useEffect,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {api} from "@/api";
import type {DashboardWidget} from "@/lib/dashboard-widgets";
import {importanceChart} from "@/lib/charts/adapters";
import {chartResult} from "@/lib/charts/model";
import {sameTable,useTableFilterQuery,useValueSelection,withFilters} from "@/lib/use-dashboard-filters";
import {ChartState} from "./charts/chart-state";
import {ImportanceChart} from "./charts/importance-chart";

export function FeatureImportanceWidget({jobID,attemptID,widget,colors=["#2563eb"],onUpdate}:{jobID:string;attemptID:string;widget:DashboardWidget;colors?:readonly string[];onUpdate:(widget:DashboardWidget)=>void}){
  const [page,setPage]=useState(0);
  const source=widget.sources.find(item=>item.kind==="table"),limit=widget.feature_importance_top_n??20,absolute=widget.feature_importance_absolute??false;
  const queryString=`limit=${limit}&offset=${page*limit}&sort=value&order=desc&absolute=${absolute}`;
  const filters=useTableFilterQuery(jobID,attemptID,widget.id,source?.name),selection=useValueSelection(widget.id,"feature"),key=["job-table",jobID,attemptID,source?.name,"feature-importance",limit,page,absolute,filters];
  useEffect(()=>setPage(0),[filters]);
  const query=useQuery({queryKey:key,queryFn:()=>api.table(jobID,attemptID,source!.name,withFilters(queryString,filters)),enabled:!!source,staleTime:10_000,placeholderData:sameTable(key)});
  const result=chartResult(query,importanceChart(query.data,colors),"No feature importance values.");
  return <ChartState result={result}>{model=><ImportanceChart model={model} page={page} limit={limit} absolute={absolute} selection={selection} onPage={setPage}
    onLimit={value=>{setPage(0);onUpdate({...widget,feature_importance_top_n:value})}}
    onAbsolute={()=>{setPage(0);onUpdate({...widget,feature_importance_absolute:!absolute})}}/>}</ChartState>;
}
