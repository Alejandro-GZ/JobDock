import {EChart,additiveClick} from "./echart";
import {SelectionKeys} from "@/components/selection-keys";
import type {ValueSelection} from "@/lib/use-dashboard-filters";
import {importanceOption} from "@/lib/charts/importance-option";
import {ChevronLeft,ChevronRight} from "lucide-react";
import {Button} from "@/components/ui/button";
import {useElementSize} from "@/lib/use-element-size";
import type {importanceChart} from "@/lib/charts/adapters";

export function ImportanceChart({model,page,limit,absolute,selection,onLimit,onAbsolute,onPage}:{model:ReturnType<typeof importanceChart>;page:number;limit:number;absolute:boolean;selection?:ValueSelection;onLimit:(value:number)=>void;onAbsolute:()=>void;onPage:(page:number)=>void}){
  const [host,viewport]=useElementSize<HTMLDivElement>();
  const items=model.series[0].points;
  return <section className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-md border bg-card p-2" aria-label={model.title}>
    <div className="mb-1 flex items-center justify-between gap-2 text-[10px] text-muted-foreground"><span className="truncate">{model.method}{model.modelName?` · ${model.modelName}`:""}</span><div className="flex items-center gap-1"><select aria-label="Feature count" className="h-6 rounded border bg-background px-1" value={limit} onChange={event=>{onLimit(Number(event.target.value))}}>{[10,20,50,100].map(value=><option key={value} value={value}>Top {value}</option>)}</select><Button variant="ghost" className="h-6 px-2 text-[10px]" onClick={()=>{onAbsolute()}}>{absolute?"Magnitude":"Signed"}</Button></div></div>
    <div ref={host} role="region" aria-label="Feature importance values" tabIndex={0} className="min-h-0 flex-1 overflow-auto focus-visible:outline-2 focus-visible:outline-ring">
      <EChart label="Feature importance bars" option={importanceOption(model,viewport.width,selection?.selected)} onClick={selection&&(event=>{const item=items[event.dataIndex];if(item)selection.toggle(item.feature,additiveClick(event))})} style={{height:Math.max(viewport.height,items.length*26+54)}}/>
      <ul className="sr-only" aria-label="Feature importance data">{items.map((item,index)=><li key={index}>{item.feature}: {model.tooltip.format(item)}</li>)}</ul>
    </div>
    <div className="flex items-center justify-end gap-1 pt-1"><span className="mr-1 text-[9px] text-muted-foreground">{page*limit+1}–{Math.min((page+1)*limit,Number(model.total))} of {model.total}</span><Button variant="ghost" size="icon" className="size-6" aria-label="Previous importance page" disabled={page===0} onClick={()=>onPage(Math.max(0,page-1))}><ChevronLeft className="size-3"/></Button><Button variant="ghost" size="icon" className="size-6" aria-label="Next importance page" disabled={(page+1)*limit>=Number(model.total)} onClick={()=>onPage(page+1)}><ChevronRight className="size-3"/></Button></div>
    <SelectionKeys selection={selection} values={items.map(item=>item.feature)}/>
  </section>;
}
