import { PageHeader } from "@/components/page-header";
import {domAnimation,LazyMotion} from "motion/react";
import * as m from "motion/react-m";
import {JobWizardSteps} from "@/components/job-wizard-step";
import {motionTransitions,useMotionPreference} from "@/lib/motion";
import {useEffect,useMemo,useRef,useState} from "react";
import {useMutation,useQuery} from "@tanstack/react-query";
import {useNavigate} from "react-router-dom";
import {AlertTriangle,Check,ChevronLeft,ChevronRight,Container,Cpu,FileCode2,FileUp,FolderCog,Gpu,LoaderCircle,MemoryStick,Server,Sparkles,Trash2} from "lucide-react";
import {toast} from "sonner";
import {api} from "@/api";
import {newPair,pairsToRecord} from "@/lib/pairs";
import {JobPairsEditor,JobSecretFields} from "@/components/job-form-arrays";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Slider} from "@/components/ui/slider";
import {calculateCapacity} from "@/lib/capacity";
import {FormProvider,useForm,useFormContext,useWatch,type FieldErrors,type FieldPath} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {FormField} from "@/components/ui/form";
import {FieldError} from "@/components/ui/field";
import {setServerFormError} from "@/lib/form-errors";
import {type BuildSourceValues} from "@/lib/forms/build-source";
import {createNewJobSchema,jobSpecFromValues,newJobDefaults,type NewJobValues} from "@/lib/forms/new-job";
import {memoryInputValue,type MemoryUnit,unitToBytes} from "@/lib/memory-units";
import {cn,formatBytes} from "@/lib/utils";
import type {Build,BuildPlan,Node,Resources} from "@/types";

type CreationMode=BuildSourceValues["mode"];
const steps=["Execution","Resources","Environment & placement"];
const modes:[CreationMode,string,string,React.ComponentType<{className?:string}>][]=[
  ["AUTO","Project (Auto)","Upload source and let Railpack detect the build.",FolderCog],
  ["DOCKERFILE","Dockerfile","Build source with your Dockerfile and context.",FileCode2],
  ["OCI","OCI image","Run an existing image reference directly.",Container],
];

function CPUField({max}:{max:number}){
  const {control}=useFormContext<NewJobValues>(),usable=max>0;
  return <FormField control={control} name="resources.cpu_millis" label="CPU cores" description={usable?`Available maximum: ${(max/1000).toFixed(1)} cores`:"No compatible online capacity; enter a queue request manually."}>{({value,onChange,...field})=><div className="flex items-center gap-4">{usable&&<Slider aria-label="CPU cores" className="flex-1" min={100} max={Math.max(100,max)} step={100} value={[Math.min(value,max)]} onValueChange={items=>onChange(Math.round(items[0]))}/>}<Input {...field} aria-label="CPU cores value" className="w-36 font-mono" type="number" min={0.1} step={0.1} value={value/1000} onChange={event=>onChange(Math.round(Number(event.target.value)*1000))}/><span className="w-12 text-xs text-muted-foreground">cores</span></div>}</FormField>;
}
function MemoryField({unit,max,onUnit}:{unit:MemoryUnit;max:number;onUnit:(unit:MemoryUnit)=>void}){
  const {control}=useFormContext<NewJobValues>();
  return <FormField control={control} name="resources.memory_bytes" label="Memory" description={max>0?`Available maximum: ${formatBytes(max)}`:"No compatible online capacity; enter a queue request manually."}>{({value,onChange,...field})=><div className="flex items-center gap-2">{max>0&&<Slider aria-label="Memory" className="flex-1" min={1} max={Math.max(1,max)} step={1024**2} value={[Math.min(value,max)]} onValueChange={items=>onChange(Math.round(items[0]))}/>}<Input {...field} aria-label="Memory value" className="w-36 font-mono" type="number" min={0} step="any" value={memoryInputValue(value,unit)} onChange={event=>onChange(unitToBytes(Number(event.target.value),unit))}/><select aria-label="Memory unit" className="h-9 w-24 rounded-md border bg-transparent px-2 text-sm" value={unit} onChange={event=>onUnit(event.target.value as MemoryUnit)}>{(["bytes","KiB","MiB","GiB"] as MemoryUnit[]).map(value=><option key={value}>{value}</option>)}</select></div>}</FormField>;
}

const stepFields: FieldPath<NewJobValues>[][]=[
  ["name","mode","source","contextPath","dockerfilePath","image","registry","command","workdir","inputFiles"],
  ["resources","targetNodeId"],["env","labels","selectors","secretRefs"],
];
function firstError(errors: unknown,prefix=""):string|undefined{
  if(!errors||typeof errors!=="object")return;
  if("message" in errors)return prefix;
  for(const [key,value] of Object.entries(errors)){if(key==="root")continue;const path=firstError(value,prefix?`${prefix}.${key}`:key);if(path)return path;}
}

function errorMessages(errors:unknown):string[]{
  if(!errors||typeof errors!=="object")return [];
  if("message" in errors&&typeof errors.message==="string")return [errors.message];
  return Object.entries(errors).filter(([key])=>key!=="ref").flatMap(([,value])=>errorMessages(value));
}

function HardwarePicker({nodes,targetNodeId,resources,onGPU,onPackage,onClear}:{nodes:Node[];targetNodeId?:string;resources:Resources;onGPU:(nodeId:string,uuid:string)=>void;onPackage:(nodeId:string,id:string)=>void;onClear:()=>void}){const selected=new Set(resources.gpu.uuids??[]);return <div className="space-y-3"><div className="flex items-center justify-between"><div><h2 className="text-sm font-semibold">Hardware affinity</h2><p className="text-xs text-muted-foreground">Selecting a GPU or CPU socket pins the job to its node.</p></div>{targetNodeId&&<Button type="button" variant="outline" size="sm" onClick={onClear}>Clear hardware affinity</Button>}</div>{nodes.filter(node=>node.gpus.length||(node.cpu_packages??[]).length).map(node=>{const disabled=Boolean(targetNodeId&&targetNodeId!==node.id);return <div key={node.id} className={cn("rounded-md border p-3",targetNodeId===node.id&&"border-primary/60 bg-primary/[.025]",disabled&&"opacity-45")}><div className="mb-3 flex items-center gap-2"><Server className="size-4"/><span className="text-sm font-medium">{node.name}</span><Badge variant="outline" className="ml-auto text-[10px]">{node.status}</Badge></div>{node.gpus.length>0&&<div className="space-y-2"><div className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><Gpu className="size-3.5"/>GPUs</div><div className="grid gap-2 sm:grid-cols-2">{node.gpus.map(gpu=><button key={gpu.uuid} type="button" disabled={disabled} aria-pressed={selected.has(gpu.uuid)} onClick={()=>onGPU(node.id,gpu.uuid)} className={cn("rounded-md border p-2 text-left text-xs hover:bg-accent",selected.has(gpu.uuid)&&"border-primary bg-primary/5")}><div className="flex items-center gap-2"><span className="font-medium">{gpu.model||"NVIDIA GPU"}</span><Badge variant={gpu.allocated?"secondary":"outline"} className="ml-auto text-[9px]">{gpu.allocated?"Allocated":"Free"}</Badge></div><div className="mt-1 text-muted-foreground">{formatBytes(gpu.vram_bytes)} VRAM · <span title={gpu.uuid} className="font-mono">{gpu.uuid.length>20?`${gpu.uuid.slice(0,17)}…`:gpu.uuid}</span></div></button>)}</div></div>}{(node.cpu_packages??[]).length>0&&<div className={cn("space-y-2",node.gpus.length&&"mt-4")}><div className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><Cpu className="size-3.5"/>CPU sockets</div><div className="grid gap-2 sm:grid-cols-2">{node.cpu_packages.map(item=><button key={item.id} type="button" disabled={disabled} aria-pressed={resources.cpu_package_id===item.id&&targetNodeId===node.id} onClick={()=>onPackage(node.id,resources.cpu_package_id===item.id&&targetNodeId===node.id?"":item.id)} className={cn("rounded-md border p-2 text-left text-xs hover:bg-accent",resources.cpu_package_id===item.id&&targetNodeId===node.id&&"border-primary bg-primary/5")}><div className="font-medium">Socket {item.id} · {item.model||"CPU"}</div><div className="mt-1 text-muted-foreground">{item.physical_cores} physical · {item.logical_cpus.length} logical cores</div></button>)}</div></div>}</div>})}{nodes.every(node=>!node.gpus.length&&!(node.cpu_packages??[]).length)&&<div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">No hardware inventory has been reported yet. Automatic CPU placement remains available.</div>}</div>}

export function NewJob(){
  const reduced=useMotionPreference(),[direction,setDirection]=useState(1),[step,setStep]=useState(0);
  const goToStep=(next:number)=>{setDirection(next>step?1:-1);setStep(next)};
  const navigate=useNavigate(),nodes=useQuery({queryKey:["nodes"],queryFn:api.nodes}),secrets=useQuery({queryKey:["secrets"],queryFn:api.secrets}),capabilities=useQuery({queryKey:["capabilities"],queryFn:api.capabilities});
  const schema=useMemo(()=>createNewJobSchema({nodes:nodes.data,secrets:secrets.data}),[nodes.data,secrets.data]);
  const form=useForm<NewJobValues>({resolver:zodResolver(schema,undefined,{mode:"sync"}),defaultValues:{...newJobDefaults(),env:[newPair()]},mode:"onChange",shouldUnregister:false,shouldFocusError:false});
  const {mode,image,command,workdir,inputFiles,resources,memoryUnit,targetNodeId,selectors}=useWatch({control:form.control}) as NewJobValues;
  // Only the ref is registered: the native blur handler would replace our file list with the DOM FileList.
  const inputFilesField=form.register("inputFiles");
  const pendingFocus=useRef<FieldPath<NewJobValues>|null>(null);
  useEffect(()=>{if(pendingFocus.current){form.setFocus(pendingFocus.current);pendingFocus.current=null}else if(step>0&&document.scrollingElement)document.scrollingElement.scrollTop=0},[step]);
  const invalid=(errors:FieldErrors<NewJobValues>)=>{
    const path=firstError(errors) as FieldPath<NewJobValues>|undefined;
    if(path){const destination=stepFields.findIndex(fields=>fields.some(field=>path===field||path.startsWith(field+".")));if(destination>=0&&destination!==step){pendingFocus.current=path;goToStep(destination)}else form.setFocus(path)}
    form.setError("root.validation",{message:"Review the highlighted fields before continuing."});
  };
  const setMode=(mode:CreationMode)=>{form.setValue("mode",mode);form.clearErrors()};
  const [build,setBuild]=useState<Build>(),[plan,setPlan]=useState<BuildPlan>();
  const setResources=(update:(current:NewJobValues["resources"])=>NewJobValues["resources"])=>form.setValue("resources",update(form.getValues("resources")),{shouldDirty:true,shouldValidate:true});
  const setTargetNodeId=(value:string|undefined)=>form.setValue("targetNodeId",value??"",{shouldDirty:true});
  const setMemoryUnit=(value:MemoryUnit)=>form.setValue("memoryUnit",value,{shouldDirty:true});
  const setInputFiles=(update:(current:File[])=>File[])=>form.setValue("inputFiles",update(form.getValues("inputFiles")),{shouldDirty:true,shouldValidate:true});
  const selectorRecord=pairsToRecord(selectors),capacity=useMemo(()=>calculateCapacity(nodes.data??[],selectorRecord,resources,targetNodeId),[nodes.data,selectorRecord,resources,targetNodeId]),allLabelKeys=[...new Set((nodes.data??[]).flatMap(n=>Object.keys(n.labels)))],allLabelValues=[...new Set((nodes.data??[]).flatMap(n=>Object.values(n.labels)))];
  const targetNode=(nodes.data??[]).find(node=>node.id===targetNodeId),selectorMismatch=Boolean(targetNode&&Object.entries(selectorRecord).some(([key,value])=>targetNode.labels[key]!==value));
  const inventoryNodes=(nodes.data??[]).filter(node=>Object.entries(selectorRecord).every(([key,value])=>node.labels[key]===value));
  const selectedPackage=resources.cpu_package_id&&targetNode?targetNode.cpu_packages.find(item=>item.id===resources.cpu_package_id):undefined;
  const cpuMax=selectedPackage?Math.max(0,selectedPackage.total_millis-selectedPackage.allocated_millis):targetNode?Math.max(0,targetNode.cpu_total_millis-targetNode.cpu_allocated_millis):capacity.cpuMax;
  const memoryMax=targetNode?Math.max(0,targetNode.memory_total_bytes-targetNode.memory_allocated_bytes):capacity.memoryMax;
  const toggleGPU=(nodeId:string,uuid:string)=>{if(targetNodeId&&targetNodeId!==nodeId)return;setResources(current=>{const uuids=current.gpu.uuids??[],next=uuids.includes(uuid)?uuids.filter(id=>id!==uuid):[...uuids,uuid];if(next.length===0&&!current.cpu_package_id)setTargetNodeId(undefined);else setTargetNodeId(nodeId);return {...current,gpu:{count:next.length,min_vram_bytes:0,uuids:next}}})};
  const selectPackage=(nodeId:string,id:string)=>{if(targetNodeId&&targetNodeId!==nodeId)return;setResources(current=>{if(!id&&(current.gpu.uuids??[]).length===0)setTargetNodeId(undefined);else setTargetNodeId(nodeId);return {...current,cpu_package_id:id}})};
  const clearAffinity=()=>{setTargetNodeId(undefined);setResources(current=>({...current,cpu_package_id:"",gpu:{count:0,min_vram_bytes:0,uuids:[]}}))};
  const resetBuild=()=>{setBuild(undefined);setPlan(undefined)};
  const sourceBuildsEnabled=capabilities.data?.source_builds.enabled!==false;
  useEffect(()=>{if(!sourceBuildsEnabled&&mode!=="OCI"){setMode("OCI");resetBuild()}},[sourceBuildsEnabled,mode]);
  const selectMode=(next:CreationMode)=>{if(next!=="OCI"&&!sourceBuildsEnabled)return;setMode(next);resetBuild()};
  const prepare=useMutation({mutationFn:async(values:BuildSourceValues)=>{
    const {name,source,mode,contextPath,dockerfilePath}=values;
    const created=await api.createBuild(name,source!,mode==="AUTO"?"RAILPACK":"DOCKERFILE",mode==="DOCKERFILE"?{contextPath,dockerfilePath}:undefined);
    setBuild(created);
    if(created.status==="FAILED")throw new Error(created.failure_reason||"Project analysis failed.");
    if(mode==="AUTO"){
      const detected=await api.buildPlan(created.id);
      setPlan(detected);
      toast.success("Project detected",{description:"Review the detected configuration before continuing."});
      return false;
    }
    return true;
  }});
  const preparing=prepare.isPending;
  const next=async()=>{
    if(preparing||create.isPending)return;
    if(step===0){
      form.clearErrors("root");
      if(!await form.trigger(stepFields[0],{shouldFocus:true}))return;
      if(mode!=="OCI"&&!build){
        try{if(!await prepare.mutateAsync(form.getValues()))return}catch(cause){resetBuild();setServerFormError(cause,form.setError);return}
      }
    }
    if(step===1&&!await form.trigger(stepFields[1],{shouldFocus:true}))return;
    goToStep(Math.min(2,step+1));
  };
  const create=useMutation({mutationFn:async(values:NewJobValues)=>{
    let runtimeImage=values.image.trim();
    if(values.mode!=="OCI"){
      if(!build)throw new Error("Prepare the source build before creating the job.");
      let current=await api.build(build.id);
      if(!["BUILDING","SUCCEEDED"].includes(current.status))current=await api.confirmBuild(current.id);
      const deadline=Date.now()+30*60*1000;
      while(!["SUCCEEDED","FAILED","CANCELLED"].includes(current.status)){
        if(Date.now()>deadline)throw new Error("The build is still running. Open Builds to follow it and create the job when it finishes.");
        await new Promise(resolve=>setTimeout(resolve,2000));
        current=await api.build(current.id);
        setBuild(current);
      }
      if(current.status!=="SUCCEEDED"||!current.artifact_reference)throw new Error(current.failure_reason||`Build ended as ${current.status}.`);
      runtimeImage=current.artifact_reference;
    }
    const spec=jobSpecFromValues(values,runtimeImage);
    return api.createJob(spec,values.inputFiles);
  },onSuccess:job=>{toast.success(mode==="OCI"?"Job created":"Image built and job created");navigate(`/jobs/${job.id}`)}});
  const submit=async(values:NewJobValues)=>{form.clearErrors("root");try{await create.mutateAsync(values)}catch(error){setServerFormError(error,form.setError)}};

  return <FormProvider {...form}><LazyMotion features={domAnimation} strict><form noValidate aria-busy={preparing||form.formState.isSubmitting} onSubmit={event=>{event.preventDefault();if(preparing||form.formState.isSubmitting)return;if(step<2){void next();return}void form.handleSubmit(submit,invalid)(event)}} className="new-job-form mx-auto max-w-4xl space-y-6"><div><PageHeader title="New job" parent={{to:"/jobs",label:"Jobs"}}/><div className="relative mt-5 grid grid-cols-3 border-b">{steps.map((label,index)=><button type="button" key={label} aria-current={index===step?"step":undefined} className={cn("flex flex-col gap-1 border-b-2 px-2 pb-3 text-left text-xs sm:flex-row sm:items-center sm:gap-2 sm:text-sm text-muted-foreground",index===step&&"font-medium text-foreground",index<step&&"text-foreground")} disabled={preparing||create.isPending} onClick={()=>index<step&&goToStep(index)}><span className={cn("grid size-5 place-items-center rounded-full border text-[10px]",index<=step&&"border-primary")}>{index<step?<Check className="size-3"/>:index+1}</span>{label}</button>)}<m.span aria-hidden className="pointer-events-none absolute bottom-0 left-0 h-0.5 w-1/3 bg-primary" initial={false} animate={{x:`${step*100}%`}} transition={reduced?motionTransitions.instant:motionTransitions.normal}/></div></div>
    <fieldset className="min-w-0" disabled={preparing||create.isPending} aria-busy={preparing||create.isPending}><JobWizardSteps step={step} direction={direction}>{[
    <div key="0" className="space-y-6"><div><Label>Execution source</Label><div className="mt-2 grid gap-2 md:grid-cols-3">{modes.map(([value,title,description,Icon])=>{const disabled=value!=="OCI"&&!sourceBuildsEnabled;return <button type="button" key={value} disabled={disabled} aria-pressed={mode===value} onClick={()=>selectMode(value)} className={cn("relative rounded-md border p-4 text-left transition-colors hover:bg-accent/50 disabled:cursor-not-allowed disabled:opacity-45",mode===value&&"border-primary bg-primary/5 ring-1 ring-primary")}><div className="flex items-center gap-2 text-sm font-medium"><Icon className="size-4"/>{title}{value==="AUTO"&&sourceBuildsEnabled&&<Badge className="ml-auto" variant="secondary"><Sparkles className="size-3"/>Recommended</Badge>}</div><p className="mt-2 text-xs leading-5 text-muted-foreground">{description}</p></button>})}</div>{!sourceBuildsEnabled&&<div className="mt-3 flex gap-3 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm"><AlertTriangle className="size-5 shrink-0 text-amber-600"/><div><p className="font-medium">Source builds are unavailable</p><p className="text-muted-foreground">{capabilities.data?.source_builds.reason} Ask an administrator to enable the builder profile.</p></div></div>}</div>
      <div className="grid gap-5 md:grid-cols-2"><FormField control={form.control} name="name" label="Job name">{field=><Input {...field} autoFocus onChange={event=>{field.onChange(event);resetBuild()}} placeholder="nightly-training"/>}</FormField>
        {mode==="OCI"?<div key="oci" className="contents"><FormField control={form.control} name="image" label="OCI image">{field=><Input {...field} placeholder="registry.example.com/team/image:tag"/>}</FormField><FormField control={form.control} name="registry" label="Registry credential">{field=><select {...field} className="flex h-9 w-full rounded-md border bg-transparent px-3 text-sm"><option value="">None</option>{(secrets.data??[]).filter(secret=>secret.kind==="registry").map(secret=><option key={secret.id} value={secret.name}>{secret.name}</option>)}</select>}</FormField></div>:<div key={mode} className="contents"><FormField control={form.control} name="source" label="Project archive" description="ZIP, TAR.GZ or TGZ. The source is immutable once uploaded.">{({value,onChange,...field})=><div className="space-y-1.5"><Input {...field} type="file" accept=".zip,.tar.gz,.tgz,application/zip,application/gzip" onChange={event=>{onChange(event.target.files?.[0]??null);resetBuild()}}/>{value&&<p className="truncate text-xs text-muted-foreground">{value.name}</p>}</div>}</FormField>{mode==="DOCKERFILE"&&<><FormField control={form.control} name="contextPath" label="Build context" description="Path relative to the archive root.">{field=><Input {...field} onChange={event=>{field.onChange(event);resetBuild()}} placeholder="."/>}</FormField><FormField control={form.control} name="dockerfilePath" label="Dockerfile path" description="Path relative to the archive root.">{field=><Input {...field} onChange={event=>{field.onChange(event);resetBuild()}} placeholder="Dockerfile"/>}</FormField></>}</div>}
        <FormField control={form.control} name="command" label="Command" description={mode==="AUTO"?"Optional runtime override. Leave empty to use the detected image entrypoint.":"Arguments are passed directly; no shell expansion is performed."}>{field=><div className="relative"><Input {...field} placeholder={plan?.entrypoint||"python train.py --epochs 20"}/>{mode==="AUTO"&&<Badge variant="outline" className="absolute right-2 top-1.5">{command.trim()?"Override":"Image default"}</Badge>}</div>}</FormField><FormField control={form.control} name="workdir" label="Working directory" description={mode==="AUTO"?"Optional runtime override.":undefined}>{field=><div className="relative"><Input {...field} placeholder={"/workspace"}/>{mode==="AUTO"&&<Badge variant="outline" className="absolute right-2 top-1.5">{workdir.trim()?"Override":"Image default"}</Badge>}</div>}</FormField>
      </div>
      {plan&&<div className="overflow-hidden rounded-md border"><div className="flex items-center justify-between border-b bg-muted/20 px-4 py-3"><div className="flex items-center gap-2 text-sm font-medium"><Sparkles className="size-4 text-primary"/>Detected by Railpack</div><Badge variant="secondary">Automatic</Badge></div><dl className="grid sm:grid-cols-2 lg:grid-cols-4">{[["Provider",plan.provider],["Runtime",plan.runtime],["Package manager",plan.package_manager],["Entrypoint",plan.entrypoint]].map(([label,value])=><div key={label} className="border-b p-4 last:border-0 lg:border-b-0 lg:border-r"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm font-medium">{value||"Not reported"}</dd></div>)}</dl><p className="border-t px-4 py-2 text-xs text-muted-foreground">Detected values describe the image build. Fields marked Override above replace runtime behavior only.</p></div>}
      <div className="space-y-2"><Label htmlFor="job-inputs">Runtime input files</Label><div className="flex items-center gap-3"><Input name={inputFilesField.name} ref={inputFilesField.ref} id="job-inputs" aria-invalid={Boolean(form.formState.errors.inputFiles)} aria-describedby={form.formState.errors.inputFiles?"job-input-errors":undefined} type="file" multiple className="max-w-lg" onChange={event=>{const incoming=Array.from(event.target.files??[]);setInputFiles(current=>[...current,...incoming.filter(file=>!current.some(item=>(item.webkitRelativePath||item.name)===(file.webkitRelativePath||file.name)))]);event.target.value=""}}/><span className="text-xs text-muted-foreground">Mounted read-only at /jobdock/input</span></div>{inputFiles.length>0&&<div className="divide-y rounded-md border">{inputFiles.map((file,index)=><div key={`${file.webkitRelativePath||file.name}-${index}`} className="flex items-center gap-2 px-3 py-2 text-xs"><FileUp className="size-3.5 text-muted-foreground"/><span className="min-w-0 flex-1 truncate font-mono">{file.webkitRelativePath||file.name}</span><span className="text-muted-foreground">{formatBytes(file.size)}</span><Button type="button" variant="ghost" size="icon" className="size-7" aria-label={`Remove ${file.name}`} onClick={()=>setInputFiles(files=>files.filter((_,item)=>item!==index))}><Trash2 className="size-3.5"/></Button></div>)}</div>}<FieldError id="job-input-errors">{form.formState.errors.inputFiles?.message??form.formState.errors.inputFiles?.find?.(error=>error?.message)?.message}</FieldError><p className="text-xs text-muted-foreground">{inputFiles.length} files · {formatBytes(inputFiles.reduce((total,file)=>total+file.size,0))}. These are separate from the source used to build the image.</p></div>
    </div>,
    <div key="1" className="space-y-6"><div className="grid gap-5 md:grid-cols-2"><div className="rounded-md border p-4"><div className="mb-3 flex items-center gap-2 text-sm font-medium"><Cpu className="size-4"/>Compute</div><CPUField max={cpuMax}/></div><div className="rounded-md border p-4"><div className="mb-3 flex items-center gap-2 text-sm font-medium"><MemoryStick className="size-4"/>Memory</div><MemoryField unit={memoryUnit} max={memoryMax} onUnit={setMemoryUnit}/></div></div><HardwarePicker nodes={inventoryNodes} targetNodeId={targetNodeId} resources={resources} onGPU={toggleGPU} onPackage={selectPackage} onClear={clearAffinity}/><FieldError>{[...errorMessages(form.formState.errors.resources?.gpu),...errorMessages(form.formState.errors.resources?.cpu_package_id),...errorMessages(form.formState.errors.targetNodeId)].join("; ")}</FieldError>{(resources.gpu.uuids??[]).some(uuid=>targetNode?.gpus.find(gpu=>gpu.uuid===uuid)?.allocated)&&<div className="flex gap-3 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm"><AlertTriangle className="size-5 shrink-0 text-amber-600"/><div><p className="font-medium">Selected GPU is currently allocated</p><p className="text-muted-foreground">The job will remain queued until every selected device is free.</p></div></div>}{!capacity.feasible.length&&<div className="flex gap-3 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm"><AlertTriangle className="size-5 shrink-0 text-amber-600"/><div><p className="font-medium">No node currently fits this request</p><p className="text-muted-foreground">You can still create it; JobDock will keep it queued until compatible capacity is available.</p></div></div>}<p className="text-sm text-muted-foreground">{capacity.feasible.length} eligible node{capacity.feasible.length===1?"":"s"}{targetNode?<> · Pinned to <span className="font-medium text-foreground">{targetNode.name}</span></>:capacity.reference&&<> · Reference: <span className="font-medium text-foreground">{capacity.reference.name}</span></>}</p></div>,
    <div key="2" className="space-y-6"><div><h2 className="mb-2 text-sm font-semibold">Environment variables</h2><JobPairsEditor name="env" mode="environment"/></div><div><h2 className="mb-2 text-sm font-semibold">Secrets</h2><JobSecretFields secrets={secrets.data??[]}/></div><div><h2 className="mb-2 text-sm font-semibold">Job labels</h2><JobPairsEditor name="labels" mode="labels"/></div><div><h2 className="mb-2 text-sm font-semibold">Node selectors</h2><JobPairsEditor name="selectors" mode="selector" keySuggestions={allLabelKeys} valueSuggestions={allLabelValues}/><p className="mt-2 text-xs text-muted-foreground">{capacity.nodes.length} online nodes match these selectors.</p>{selectorMismatch&&<p role="alert" className="mt-2 text-xs text-destructive">The pinned node does not match these selectors. Change the selectors or clear hardware affinity.</p>}</div><div className="rounded-md border bg-muted/30 p-4 text-sm"><div className="flex items-center gap-2"><p className="font-medium">Review</p><Badge variant="outline">{mode==="AUTO"?"Project (Auto)":mode==="DOCKERFILE"?"Dockerfile":"OCI image"}</Badge></div><p className="mt-1 text-muted-foreground">{mode==="OCI"?image:build?.source.filename} · {resources.cpu_millis/1000} CPU · {memoryInputValue(resources.memory_bytes,memoryUnit)} {memoryUnit} · {resources.gpu.count} GPU</p>{targetNode&&<p className="mt-1 text-xs text-muted-foreground">Pinned to {targetNode.name}{resources.cpu_package_id?` · CPU socket ${resources.cpu_package_id}`:""}{resources.gpu.count?` · ${resources.gpu.count} explicit GPU${resources.gpu.count===1?"":"s"}`:""}</p>}{mode!=="OCI"&&<p className="mt-1 text-xs text-muted-foreground">BuildKit will create a managed immutable image, then JobDock will submit the same OCI JobSpec used by existing images.</p>}</div></div>,
    ]}</JobWizardSteps></fieldset>
    <div data-job-actions className="sticky bottom-0 z-20 -mx-4 space-y-2 border-t bg-background px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 lg:mx-0 lg:px-0"><FieldError>{form.formState.errors.root?.server?.message??form.formState.errors.root?.validation?.message}</FieldError><div className="flex justify-between gap-2"><Button type="button" variant="outline" disabled={step===0||create.isPending} onClick={()=>goToStep(step-1)}><ChevronLeft className="size-4"/>Back</Button>{step<2?<Button type="submit" disabled={preparing}>{preparing?<LoaderCircle className="size-4 animate-spin"/>:null}{preparing?"Analyzing…":plan&&step===0?"Use detected plan":"Continue"}{!preparing&&<ChevronRight className="size-4"/>}</Button>:<Button type="submit" disabled={create.isPending||form.formState.isSubmitting}>{create.isPending?<><LoaderCircle className="size-4 animate-spin"/>{mode==="OCI"?"Creating…":"Building & running…"}</>:mode==="OCI"?"Create job":"Build & Run"}</Button>}</div></div>
  </form></LazyMotion></FormProvider>;
}
