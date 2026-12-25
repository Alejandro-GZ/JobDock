import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Boxes, PackageSearch, Plus, Server } from "lucide-react";
import { api } from "@/api";
import { StatusBadge } from "@/components/status-badge";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { matchCommands, pageCommands } from "@/lib/commands";
import { sectionsFor } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import type { User } from "@/types";

const found = 8, recent = 5;

export default function CommandPalette({ user, open, onOpenChange }: { user: User; open: boolean; onOpenChange: (open: boolean) => void }) {
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="top-[15dvh] max-w-xl translate-y-0 gap-0 overflow-hidden p-0" aria-describedby={undefined}>
    <DialogTitle className="sr-only">Command palette</DialogTitle><DialogDescription className="sr-only">Go to a page, find a job or node by name, or run an action of this page.</DialogDescription>
    <Commands user={user} close={() => onOpenChange(false)}/>
  </DialogContent></Dialog>;
}

function Commands({ user, close }: { user: User; close: () => void }) {
  const navigate = useNavigate(), [query, setQuery] = useState(""), searching = query.trim() !== "";
  const jobs = useQuery({ queryKey: ["jobs"], queryFn: api.jobs }), nodes = useQuery({ queryKey: ["nodes"], queryFn: api.nodes });
  // Closing first gives focus back, so an action can open its own dialog.
  const run = (action: () => void) => { close(); setTimeout(action); };
  const go = (to: string) => run(() => navigate(to));
  const page = pageCommands().map(group => ({ ...group, commands: matchCommands(group.commands, query, item => `${item.label} ${item.keywords ?? ""} ${group.heading}`) }));
  const create = matchCommands([{ to: "/jobs/new", label: "New job", icon: Plus }, { to: "/builds/new", label: "New build", icon: PackageSearch }], query, item => `${item.label} create`);
  const sections = matchCommands(sectionsFor(user), query, item => `${item.label} go to`);
  const jobItems = matchCommands(jobs.data ?? [], query, job => `${job.spec.name} ${job.id}`, searching ? found : recent), nodeItems = matchCommands(nodes.data ?? [], query, node => `${node.name} ${node.id}`, searching ? found : recent);
  const pending = jobs.isPending || nodes.isPending, failed = jobs.isError || nodes.isError;
  return <Command shouldFilter={false} label="Command palette" loop>
    <CommandInput autoFocus placeholder="Search jobs and nodes, or type a command" value={query} onValueChange={setQuery}/>
    <CommandList>
      <CommandEmpty>{pending ? "Searching…" : `Nothing matches “${query.trim()}”.`}</CommandEmpty>
      {page.filter(group => group.commands.length).map(group => <CommandGroup key={group.heading} heading={group.heading}>{group.commands.map(({ label, icon: Icon, destructive, run: action }) => <CommandItem key={label} value={`page:${group.heading}:${label}`} onSelect={() => run(action)} className={cn(destructive && "text-destructive")}><Icon aria-hidden/>{label}</CommandItem>)}</CommandGroup>)}
      {create.length > 0 && <CommandGroup heading="Create">{create.map(({ to, label, icon: Icon }) => <CommandItem key={to} value={to} onSelect={() => go(to)}><Icon aria-hidden/>{label}</CommandItem>)}</CommandGroup>}
      {sections.length > 0 && <CommandGroup heading="Go to">{sections.map(({ to, label, icon: Icon }) => <CommandItem key={to} value={to} onSelect={() => go(to)}><Icon aria-hidden/>{label}</CommandItem>)}</CommandGroup>}
      {jobItems.length > 0 && <CommandGroup heading={searching ? "Jobs" : "Recent jobs"}>{jobItems.map(job => <CommandItem key={job.id} value={`job:${job.id}`} onSelect={() => go(`/jobs/${job.id}`)}><Boxes aria-hidden/><span className="min-w-0 flex-1 truncate">{job.spec.name}<span className="ml-2 font-mono text-xs text-muted-foreground">{job.id}</span></span><StatusBadge status={job.status}/></CommandItem>)}</CommandGroup>}
      {nodeItems.length > 0 && <CommandGroup heading="Nodes">{nodeItems.map(node => <CommandItem key={node.id} value={`node:${node.id}`} onSelect={() => go(`/nodes/${node.id}`)}><Server aria-hidden/><span className="min-w-0 flex-1 truncate">{node.name}</span><StatusBadge status={node.status}/></CommandItem>)}</CommandGroup>}
    </CommandList>
    {failed && <p role="alert" className="border-t px-3 py-2 text-xs text-destructive">Some results are missing: {(jobs.error ?? nodes.error)?.message}</p>}
  </Command>;
}
