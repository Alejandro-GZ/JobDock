import {useForm, useWatch} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {useMutation,useQuery} from "@tanstack/react-query";
import {FileArchive,LoaderCircle} from "lucide-react";
import {Link,useNavigate} from "react-router-dom";
import {toast} from "sonner";
import {api} from "@/api";
import {PageHeader} from "@/components/page-header";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {FormField} from "@/components/ui/form";
import {FieldError} from "@/components/ui/field";
import {setServerFormError} from "@/lib/form-errors";
import {newBuildDefaults,newBuildSchema,type NewBuildValues} from "@/lib/forms/build-source";

const parent={to:"/builds",label:"Builds"};

export function NewBuild(){
  const navigate=useNavigate();
  const form=useForm<NewBuildValues>({resolver:zodResolver(newBuildSchema,undefined,{mode:"sync"}),defaultValues:newBuildDefaults});
  const source=useWatch({control:form.control,name:"source"}),busy=form.formState.isSubmitting;
  const capabilities=useQuery({queryKey:["capabilities"],queryFn:api.capabilities});
  const create=useMutation({mutationFn:({name,source}:NewBuildValues)=>api.createBuild(name,source!),onSuccess:build=>{if(build.status==="FAILED")toast.error("Project analysis failed");else toast.success("Project analyzed");navigate(`/builds/${build.id}`)}});
  const submit=async(values:NewBuildValues)=>{
    form.clearErrors("root");
    try{await create.mutateAsync(values)}catch(error){setServerFormError(error,form.setError)}
  };
  if(capabilities.data?.source_builds.enabled===false)return <div className="mx-auto max-w-2xl space-y-4"><PageHeader title="Source builds are unavailable" parent={parent}/><div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-6"><p className="text-sm text-muted-foreground">{capabilities.data.source_builds.reason} You can still create jobs from prebuilt OCI images.</p><Button asChild className="mt-4"><Link to="/jobs/new">Create OCI job</Link></Button></div></div>;
  return <div className="mx-auto max-w-2xl space-y-6"><PageHeader title="Analyze project" parent={parent}/>
    <form noValidate aria-busy={busy} onSubmit={event=>{if(busy){event.preventDefault();return}void form.handleSubmit(submit)(event)}} className="space-y-6 rounded-md border p-6">
      <FormField control={form.control} name="name" label="Build name">{field=><Input {...field} placeholder="training-service" autoFocus required disabled={busy}/>}</FormField>
      <FormField control={form.control} name="source" label="Project archive" description="ZIP, TAR.GZ or TGZ · Railpack will detect the build configuration">{({value: _value,onChange,...field})=><div className="space-y-2"><Input {...field} type="file" accept=".zip,.tar.gz,.tgz,application/zip,application/gzip" required disabled={busy} onChange={event=>onChange(event.target.files?.[0]??null)}/>{source&&<p className="truncate text-xs text-muted-foreground">{source.name}</p>}</div>}</FormField>
      <FieldError>{form.formState.errors.root?.server?.message}</FieldError>
      <div className="flex justify-end gap-2"><Button asChild variant="ghost"><Link to="/builds">Cancel</Link></Button><Button type="submit" disabled={busy}>{busy?<LoaderCircle className="size-4 animate-spin"/>:<FileArchive className="size-4"/>}Analyze project</Button></div>
    </form>
  </div>;
}
