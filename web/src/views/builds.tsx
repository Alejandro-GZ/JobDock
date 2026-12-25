import {useQuery} from "@tanstack/react-query";
import {Link} from "react-router-dom";
import {PackageSearch,Plus} from "lucide-react";
import {api} from "@/api";
import { TableState } from "@/components/async-state";
import { EmptyState } from "@/components/empty-state";
import {StatusBadge} from "@/components/status-badge";
import {TimeAgo} from "@/components/time-ago";
import {Button} from "@/components/ui/button";
import {Table,TableBody,TableCell,TableHead,TableHeader,TableRow} from "@/components/ui/table";
import {formatBytes} from "@/lib/utils";

export function Builds(){
  const builds=useQuery({queryKey:["builds"],queryFn:api.builds,refetchInterval:5000});
  const capabilities=useQuery({queryKey:["capabilities"],queryFn:api.capabilities});
  const enabled=capabilities.data?.source_builds.enabled!==false;
  return <div className="space-y-4">
    {!enabled&&<div className="rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-sm text-muted-foreground">{capabilities.data?.source_builds.reason} Existing build history remains available.</div>}
    <div className="overflow-hidden rounded-md border bg-card"><Table>
      <TableHeader><TableRow><TableHead>Name</TableHead><TableHead className="hidden sm:table-cell">Status</TableHead><TableHead className="hidden lg:table-cell">Source</TableHead><TableHead className="hidden md:table-cell">Created</TableHead><TableHead className="text-right">{enabled?<Button asChild size="sm"><Link to="/builds/new"><Plus className="size-4"/>Analyze project</Link></Button>:<Button size="sm" disabled><Plus className="size-4"/>Analyze project</Button>}</TableHead></TableRow></TableHeader>
      <TableBody>
        {(builds.data??[]).map(build=><TableRow key={build.id}>
          <TableCell className="max-w-64"><Link className="block truncate font-medium hover:underline" to={`/builds/${build.id}`}>{build.name}</Link><div className="font-mono text-xs text-muted-foreground">{build.id.slice(0,8)}</div>
            <div className="mt-1.5 flex items-center gap-2 sm:hidden"><StatusBadge status={build.status}/></div></TableCell>
          <TableCell className="hidden sm:table-cell"><StatusBadge status={build.status}/></TableCell>
          <TableCell className="hidden max-w-64 lg:table-cell"><div className="truncate" title={build.source.filename}>{build.source.filename}</div><div className="text-xs text-muted-foreground">{build.mode==="DOCKERFILE"?"Dockerfile":"Railpack"} · {formatBytes(build.source.size)}</div></TableCell>
          <TableCell className="hidden text-muted-foreground md:table-cell"><TimeAgo value={build.created_at}/></TableCell>
          <TableCell className="text-right text-xs text-muted-foreground"><TimeAgo value={build.created_at} className="md:hidden"/></TableCell>
        </TableRow>)}
        <TableState query={builds} count={builds.data?.length??0} columns={5} name="builds" empty={<EmptyState icon={PackageSearch} title="No source builds yet" description="Upload a project and JobDock turns it into an image your jobs can run." action={enabled&&<Button asChild variant="outline" size="sm"><Link to="/builds/new">Analyze a project</Link></Button>}/>}/>
      </TableBody></Table></div></div>;
}
