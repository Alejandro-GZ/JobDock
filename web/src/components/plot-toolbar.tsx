import {useState} from "react";
import {Funnel,List,RotateCcw,ZoomIn,ZoomOut} from "lucide-react";
import {Button} from "@/components/ui/button";
import type {PlotSeries} from "@/components/observation-plot";
import {widgetMiniToolbarClassName} from "@/components/widget-mini-toolbar";

export function PlotToolbar({label,series,colors,mixedUnits,legend="auto",selected,onSeriesSelect,onFilterView,onZoomIn,onZoomOut,onReset}:{label:string;series:PlotSeries[];colors:Map<string,string>;mixedUnits:boolean;legend?:"auto"|"hidden"|"open";selected?:ReadonlySet<string>;onSeriesSelect?:(id:string,additive:boolean)=>void;onFilterView?:()=>void;onZoomIn:()=>void;onZoomOut:()=>void;onReset:()=>void}){
  const [legendOpen,setLegendOpen]=useState(legend==="open");
  return <div data-plot-toolbar className={widgetMiniToolbarClassName}>
    <Button type="button" variant="ghost" size="icon" className="size-6" aria-label={`Zoom in ${label}`} onClick={onZoomIn}><ZoomIn className="size-3"/></Button>
    <Button type="button" variant="ghost" size="icon" className="size-6" aria-label={`Zoom out ${label}`} onClick={onZoomOut}><ZoomOut className="size-3"/></Button>
    <Button type="button" variant="ghost" size="icon" className="size-6" aria-label={`Reset zoom ${label}`} onClick={onReset}><RotateCcw className="size-3"/></Button>
    {onFilterView&&<Button type="button" variant="ghost" size="icon" className="size-6" aria-label={`Filter dashboard to the visible range of ${label}`} title="Filter the dashboard to the visible range" onClick={onFilterView}><Funnel className="size-3"/></Button>}
    {legend!=="hidden"&&<><span className="mx-0.5 h-4 w-px bg-border" aria-hidden/><Button type="button" variant="ghost" size="icon" className="size-6" aria-label={`${label} legend`} aria-expanded={legendOpen} onClick={()=>setLegendOpen(value=>!value)}><List className="size-3"/></Button></>}
    {legendOpen&&<div className="absolute bottom-8 left-1/2 z-30 min-w-44 -translate-x-1/2 space-y-1 rounded-md border bg-popover p-2 text-xs shadow-lg">{series.map(item=>{const content=<><i className="size-2 rounded-full" style={{backgroundColor:colors.get(item.id)}}/><span>{item.title}</span><span className="ml-auto text-muted-foreground">{item.unit||"unitless"}</span></>;return onSeriesSelect?<button type="button" key={item.id} aria-pressed={selected?.has(item.id)??false} title="Filter the dashboard by this series" onClick={event=>onSeriesSelect(item.id,event.ctrlKey||event.metaKey||event.shiftKey)} className={`flex w-full items-center gap-2 rounded px-1 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring ${selected?.has(item.id)?"bg-accent font-medium":""}`}>{content}</button>:<div key={item.id} className="flex items-center gap-2">{content}</div>})}{mixedUnits&&<p className="border-t pt-1 text-amber-600">Independent Y scales</p>}</div>}
  </div>;
}
