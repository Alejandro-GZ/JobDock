import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

test("renders a multi-dashboard report without network access", async ({ page }, testInfo) => {
  const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
  const runtime=await readFile(path.join(root,"dist","report","report.js"),"utf8");
  const styles=await readFile(path.join(root,"dist","report","report.css"),"utf8");
  const generatedAt="2026-08-29T12:00:00Z";
  const manifest={schema_version:1,jobdock_version:"v-test",generated_at:generatedAt,theme:"dark",job:{id:"job-1",name:"Offline training report",status:"SUCCEEDED",created_at:"2026-08-29T11:57:00Z",started_at:"2026-08-29T11:58:00Z",finished_at:generatedAt},attempt:{id:"attempt-1",attempt_number:3,status:"SUCCEEDED",created_at:"2026-08-29T11:57:00Z",started_at:"2026-08-29T11:58:00Z",finished_at:generatedAt},dashboards:[
    {id:"overview",name:"Training overview",is_default:true,schema_version:1,updated_at:generatedAt,config:{appearance:{schema_version:1,palette:{id:"ocean",version:1}},widgets:[{id:"loss",type:"lineplot",title:"Loss",grid_columns:12,size:{columns:8,rows:6},position:{x:0,y:0},sources:[{kind:"metric",name:"loss"},{kind:"metric",name:"accuracy"}],x_axis:"step"},{id:"progress",type:"progress",grid_columns:12,size:{columns:4,rows:6},position:{x:8,y:0},sources:[{kind:"progress",name:"progress"}]}]}},
    {id:"quality",name:"Quality",is_default:false,schema_version:1,updated_at:generatedAt,config:{appearance:{schema_version:1,palette:{id:"forest",version:1}},widgets:[{id:"confusion",type:"confusion_matrix",title:"Confusion matrix",grid_columns:12,size:{columns:7,rows:6},position:{x:0,y:0},sources:[{kind:"matrix",name:"confusion"}]},{id:"logs",type:"logs",title:"Logs",grid_columns:12,size:{columns:5,rows:6},position:{x:7,y:0},sources:[{kind:"log",name:"stdout"},{kind:"log",name:"stderr"}]}]}}
  ,{id:"table",name:"Table",is_default:false,schema_version:1,updated_at:generatedAt,config:{widgets:[{id:"results",type:"data_grid",title:"Results",grid_columns:12,size:{columns:12,rows:6},position:{x:0,y:0},sources:[{kind:"table",name:"results"}],table_page_size:1}]}}],sources:{metrics:[{name:"loss",unit:"ratio",points:[{captured_at:"2026-08-29T11:59:00Z",step:1,value:.8,sample_count:1},{captured_at:"2026-08-29T12:00:00Z",step:2,value:.4,sample_count:1}],last:.4,min:.4,max:.8,avg:.6,sample_count:2},{name:"accuracy",unit:"ratio",points:[{captured_at:"2026-08-29T11:59:00Z",step:1,value:.7,sample_count:1},{captured_at:"2026-08-29T12:00:00Z",step:2,value:.925,sample_count:1}],last:.925,min:.7,max:.925,avg:.8125,sample_count:2}],resources:[],matrices:{confusion:{id:1,attempt_id:"attempt-1",name:"confusion",matrix_type:"confusion_matrix",values:[[18,2],[1,19]],row_labels:["actual 0","actual 1"],column_labels:["predicted 0","predicted 1"]}},distributions:{},tables:{results:{attempt_id:"attempt-1",name:"results",subtype:"table",columns:[{name:"label",type:"string"},{name:"score",type:"number",unit:"ms"}],total:2,items:[{cursor:1,timestamp:generatedAt,values:{label:"Alpha",score:2}},{cursor:2,timestamp:generatedAt,values:{label:"Beta",score:1}}]}},logs:{stdout:"training complete\naccuracy=0.925\n",stderr:"warning: final batch retried\n"},log_fragments:[{stream:"stdout",text:"training complete\n"},{stream:"stderr",text:"warning: final batch retried\n"},{stream:"stdout",text:"accuracy=0.925\n"}],progress:{attempt_id:"attempt-1",global_progress:1,milestones:[],reached:[]},checkpoints:[]},warnings:[]};
  const encoded=Buffer.from(JSON.stringify(manifest)).toString("base64");
  const safeRuntime=runtime.replaceAll("</script","<\\/script");
  const hash=createHash("sha256").update(safeRuntime).digest("base64");
  const csp=`default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; form-action 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'`;
  const html=`<!doctype html><html lang="en" class="dark"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>${styles}</style></head><body><div id="root"></div><script id="jobdock-report-data" type="application/json">${encoded}</script><script>${safeRuntime}</script></body></html>`;
  const reportPath=testInfo.outputPath("jobdock-report.html");
  await writeFile(reportPath,html);
  const externalRequests:string[]=[],runtimeErrors:string[]=[];
  page.on("request",request=>{if(/^https?:/.test(request.url()))externalRequests.push(request.url())});
  page.on("console",message=>{if(message.type()==="error")runtimeErrors.push(message.text())});
  page.on("pageerror",error=>runtimeErrors.push(error.message));
  await page.goto(pathToFileURL(reportPath).href);
  expect(runtimeErrors).toEqual([]);
  await expect(page.getByRole("main",{name:"Offline training report metrics report"})).toBeVisible();
  await expect(page.getByRole("img",{name:"JobDock"})).toBeVisible();
  await expect(page.getByText("Offline training report")).toBeVisible();
  await expect(page.getByText("2m 0s")).toBeVisible();
  await expect(page.locator('[data-report-status="SUCCEEDED"]')).toHaveText("SUCCEEDED");
  await expect(page.locator("[data-dashboard-grid]")).toBeVisible();
  await expect(page.locator('[data-widget-type="lineplot"]')).toHaveAttribute("data-size","8x6");
  const plot=page.getByRole("img",{name:/Loss lineplot with 4 points/});
  await expect(plot).toBeVisible();
  await plot.hover({position:{x:500,y:120}});
  await expect(page.locator("[data-plot-tooltip]")).toContainText("loss");
  await expect(page.locator("[data-plot-tooltip]")).toContainText("accuracy");
  await expect(page.getByRole("button",{name:"Create dashboard"})).toHaveCount(0);
  await page.screenshot({path:testInfo.outputPath("offline-dashboard-overview.png"),fullPage:true});
  await page.getByRole("tab",{name:"Quality"}).click();
  await expect(page.getByText("accuracy=0.925")).toBeVisible();
  await expect(page.locator('[data-log-stream="stderr"]')).toContainText("warning: final batch retried");
  await expect(page.getByLabel("Log output")).toHaveText("training complete\nwarning: final batch retried\naccuracy=0.925\n");
  await expect(page.getByRole("grid",{name:"confusion confusion matrix"})).toBeVisible();
  await expect(page.getByRole("gridcell")).toHaveCount(4);
  await expect(page.getByText(/Edit dashboard|Rerun|Delete job/)).toHaveCount(0);
  await page.screenshot({path:testInfo.outputPath("offline-dashboard.png"),fullPage:true});
  await page.getByRole("tab", {name:"Table",exact:true}).click();
  await expect(page.getByRole("cell", {name:"Alpha",exact:true})).toBeVisible();
  await page.getByRole("button", {name:"Next page",exact:true}).click();
  await expect(page.getByRole("cell", {name:"Beta",exact:true})).toBeVisible();
  await page.getByLabel("Filter label").fill("Alpha");
  await expect(page.getByRole("cell", {name:"Alpha",exact:true})).toBeVisible();
  await expect(page.getByText("Page 1", {exact:true})).toBeVisible();
  expect(externalRequests).toEqual([]);
});
