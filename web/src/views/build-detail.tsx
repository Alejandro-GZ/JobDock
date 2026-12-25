import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {Link,useNavigate,useParams} from "react-router-dom";
import {AlertTriangle,Check,Code2,Copy,LoaderCircle,PackageCheck,Play,Trash2,X} from "lucide-react";
import {toast} from "sonner";
import {api} from "@/api";
import {ErrorState,StaleNotice} from "@/components/async-state";
import {BuildLog} from "@/components/build-log";
import {PageHeader} from "@/components/page-header";
import {DetailSkeleton} from "@/components/skeletons";
import {StatusBadge} from "@/components/status-badge";
import {AlertDialog,AlertDialogAction,AlertDialogCancel,AlertDialogContent,AlertDialogDescription,AlertDialogFooter,AlertDialogHeader,AlertDialogTitle,AlertDialogTrigger} from "@/components/ui/alert-dialog";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {usePageCommands} from "@/lib/commands";
import {copyText} from "@/lib/clipboard";

const finished=new Set(["SUCCEEDED","FAILED","CANCELLED"]);

export function BuildDetail(){
  const {id=""}=useParams(),navigate=useNavigate(),queryClient=useQueryClient();
  const build=useQuery({queryKey:["build",id],queryFn:()=>api.build(id),refetchInterval:query=>query.state.data&&finished.has(query.state.data.status)?30_000:3000});
  const hasPlan=build.data?.mode==="RAILPACK"&&build.data.status!=="CREATED";
  const plan=useQuery({queryKey:["build-plan",id],queryFn:()=>api.buildPlan(id),enabled:Boolean(hasPlan)});
  // The status is part of the key so the last lines are read once more when the build ends.
  const logs=useQuery({queryKey:["build-logs",id,build.data?.status],queryFn:()=>api.buildLogs(id),enabled:Boolean(build.data),placeholderData:(previous,earlier)=>earlier?.queryKey[1]===id?previous:undefined,refetchInterval:build.data&&["ANALYZING","BUILDING"].includes(build.data.status)?1000:false});
  const refresh=async()=>{await Promise.all([queryClient.invalidateQueries({queryKey:["build",id]}),queryClient.invalidateQueries({queryKey:["build-plan",id]})])};
  const confirm=useMutation({mutationFn:()=>api.confirmBuild(id),onSuccess:async()=>{toast.success("Build queued");await refresh()},onError:(cause:Error)=>toast.error(cause.message)});
  const cancel=useMutation({mutationFn:()=>api.cancelBuild(id),onSuccess:async()=>{toast.success("Build cancelled");await refresh()},onError:(cause:Error)=>toast.error(cause.message)});
  const remove=useMutation({mutationFn:()=>api.deleteBuild(id),onSuccess:async()=>{toast.success("Build deleted");await queryClient.invalidateQueries({queryKey:["builds"]});navigate("/builds")},onError:(cause:Error)=>toast.error(cause.message)});
  const running=build.data&&["CREATED","ANALYZING","BUILDING"].includes(build.data.status);
  usePageCommands("This build",build.data?[
    {label:"New job from this image",icon:Play,keywords:"run",run:()=>navigate("/jobs/new")},
    {label:"Copy build ID",icon:Copy,run:()=>copyText(id,"Build ID")},
    ...(running?[{label:"Cancel build",icon:X,destructive:true,run:()=>cancel.mutate()}]:[]),
  ]:[]);
  if(!build.data)return build.isError?<ErrorState query={build} name="this build" secondaryAction={<Button asChild size="sm" variant="ghost"><Link to="/builds">Back to builds</Link></Button>}/>:<DetailSkeleton label="Loading build"/>;
  const item=build.data;
  const deletable=!["ANALYZING","BUILDING"].includes(item.status);
  return <div className="space-y-5"><PageHeader title={item.name} parent={{to:"/builds",label:"Builds"}} badges={<StatusBadge status={item.status}/>} description={<span className="break-all font-mono">{item.id}</span>} actions={<AlertDialog><AlertDialogTrigger asChild><Button variant="outline" size="sm" className="text-destructive hover:text-destructive" disabled={!deletable||remove.isPending}><Trash2 className="size-4"/>Delete build</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this build?</AlertDialogTitle><AlertDialogDescription>This permanently removes the source archive, analysis, logs and managed OCI artifact. A build whose image is still referenced by a non-deleted job cannot be deleted.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={()=>remove.mutate()}>Delete build</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>}/>
    {build.isError&&<StaleNotice query={build} name="this build"/>}
    {item.status==="FAILED"&&<section className="flex gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-4"><AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive"/><div><h2 className="text-sm font-medium">Build failed</h2><p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{item.failure_reason}</p></div></section>}
    {plan.data&&<section className="overflow-hidden rounded-md border bg-card"><div className="flex items-center justify-between border-b px-4 py-3"><div className="flex items-center gap-2"><PackageCheck className="size-4"/><h2 className="text-sm font-medium">Detected configuration</h2>{plan.data.confirmed_at&&<Badge variant="secondary" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"><Check className="size-3"/>Confirmed</Badge>}</div><span className="text-xs text-muted-foreground">Railpack {plan.data.railpack_version||"unknown"}</span></div>
      <dl className="grid sm:grid-cols-2 lg:grid-cols-4"><Detected label="Provider" value={plan.data.provider}/><Detected label="Runtime" value={plan.data.runtime}/><Detected label="Package manager" value={plan.data.package_manager}/><Detected label="Entrypoint" value={plan.data.entrypoint} mono/></dl>
      {!plan.data.confirmed_at&&item.status==="ANALYZING"&&<div className="flex justify-end gap-2 border-t bg-muted/20 px-4 py-3"><Button variant="outline" onClick={()=>cancel.mutate()} disabled={cancel.isPending}><X className="size-4"/>Cancel</Button><Button onClick={()=>confirm.mutate()} disabled={confirm.isPending}>{confirm.isPending?<LoaderCircle className="size-4 animate-spin"/>:<Check className="size-4"/>}Confirm build plan</Button></div>}
    </section>}
    {item.mode==="DOCKERFILE"&&item.status==="CREATED"&&<section className="flex items-center justify-between rounded-md border p-4"><div><h2 className="text-sm font-medium">Dockerfile build</h2><p className="text-xs text-muted-foreground">BuildKit will use the Dockerfile at the project root.</p></div><Button onClick={()=>confirm.mutate()} disabled={confirm.isPending}>{confirm.isPending?<LoaderCircle className="size-4 animate-spin"/>:<Play className="size-4"/>}Start build</Button></section>}
    {item.status==="BUILDING"&&<div className="flex justify-end"><Button variant="outline" onClick={()=>cancel.mutate()} disabled={cancel.isPending}><X className="size-4"/>Cancel build</Button></div>}
    {item.status==="SUCCEEDED"&&item.oci_digest&&<ManagedImage artifactAvailable={item.artifact_available} artifactReference={item.artifact_reference} digest={item.oci_digest}/>}
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]"><BuildLog text={logs.data??""} live={["ANALYZING","BUILDING"].includes(item.status)}/>
      <section className="rounded-md border bg-card"><div className="flex h-11 items-center gap-2 border-b px-4"><Code2 className="size-4"/><h2 className="text-sm font-medium">Source identity</h2></div><dl className="space-y-3 p-4 text-sm"><Metadata label="Mode" value={item.mode==="DOCKERFILE"?"Dockerfile":"Railpack"}/>{item.mode==="DOCKERFILE"&&<><Metadata label="Build context" value={item.context_path||"."} mono/><Metadata label="Dockerfile" value={item.dockerfile_path||"Dockerfile"} mono/></>}<Metadata label="Archive" value={item.source.filename}/><Metadata label="SHA-256" value={item.source.sha256} mono/><Metadata label="Created" value={new Date(item.created_at).toLocaleString()}/></dl></section></div>
  </div>;
}

function Detected({label,value,mono=false}:{label:string;value:string;mono?:boolean}){return <div className="min-w-0 border-b p-4 sm:border-r lg:border-b-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className={`${mono?"font-mono text-xs":"text-sm font-medium"} mt-1 break-words`}>{value||"Not reported"}</dd></div>}
function Metadata({label,value,mono=false}:{label:string;value:string;mono?:boolean}){return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className={`${mono?"font-mono text-[11px]":""} mt-0.5 break-all`}>{value}</dd></div>}

export function ManagedImage({artifactAvailable,artifactReference,digest}:{artifactAvailable:boolean;artifactReference?:string;digest:string}){
  const copyReference=()=>copyText(artifactReference,"Image reference");
  return <section className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-4">
    <div className="flex items-center gap-2 text-sm font-medium"><Check className="size-4 text-emerald-600"/>{artifactAvailable?"Managed image ready":"Managed image expired"}</div>
    {artifactAvailable&&artifactReference?<div className="mt-2 flex min-w-0 items-center gap-2"><code className="min-w-0 flex-1 break-all rounded-md border bg-background/70 px-3 py-2 font-mono text-xs text-foreground">{artifactReference}</code><Button type="button" variant="outline" size="icon" className="shrink-0" title="Copy image reference" onClick={copyReference}><Copy className="size-4"/><span className="sr-only">Copy image reference</span></Button></div>:<p className="mt-1 text-xs text-muted-foreground">Create an explicit rebuild before starting new jobs from this build.</p>}
    <div className="mt-2 break-all font-mono text-xs text-muted-foreground">{digest}</div>
  </section>;
}
