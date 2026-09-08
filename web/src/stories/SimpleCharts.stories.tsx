import type { Meta, StoryObj } from "@storybook/react-vite";
import { LineChart, AreaChart, BarChart, ScatterChart } from "@/components/charts/simple-charts";
import { chartAxis, jobDockChartTheme } from "@/lib/charts/model";
import type { SimpleChartModel } from "@/lib/charts/simple";

const model: SimpleChartModel = {
  title:"Latency by step",unit:"ms",colors:[],theme:jobDockChartTheme,
  axes:{x:chartAxis("Step"),y:chartAxis("Latency","ms")},
  tooltip:{format:point=>`${point.y} ms`},legend:{visible:true,items:[]},
  series:[
    {id:"train",title:"Training",unit:"ms",color:"",points:[{x:0,y:0},{x:1,y:20},{x:2,y:null},{x:3,y:35},{x:4,y:12}]},
    {id:"test",title:"Validation",unit:"ms",color:"",points:[{x:0,y:10},{x:1,y:15},{x:2,y:-5},{x:3,y:25},{x:4,y:18}]},
  ],
};
const meta = {title:"Charts/SimpleCharts",component:LineChart,args:{result:{status:"ready",model},height:360}} satisfies Meta<typeof LineChart>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Line: Story = {};
export const Area: Story = {render:props=><AreaChart {...props}/>};
export const Bar: Story = {render:props=><BarChart {...props}/>};
export const Scatter: Story = {render:props=><ScatterChart {...props}/>};
export const Loading: Story = {args:{result:{status:"loading"}}};
export const Empty: Story = {args:{result:{status:"empty",message:"No chart samples."}}};
export const Error: Story = {args:{result:{status:"error",message:"Chart data could not be loaded."}}};
export const SinglePoint: Story = {args:{result:{status:"ready",model:{...model,series:[{...model.series[0],points:[{x:1,y:5}]}]}}}};
export const MixedUnits: Story = {args:{result:{status:"ready",model:{...model,series:[model.series[0],{...model.series[1],unit:"%"}]}}}};
export const NoLegend: Story = {args:{result:{status:"ready",model:{...model,legend:{visible:false,items:[]}}}}};
export const CustomColor: Story = {args:{result:{status:"ready",model:{...model,series:[{...model.series[0],color:"var(--chart-4)"}]}}}};
