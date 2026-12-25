import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import { TableState } from "@/components/async-state";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { TimeAgo } from "@/components/time-ago";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const scopeLabels: Record<string, string> = { "nodes:read": "Read nodes", "jobs:read": "Read jobs", "jobs:write": "Run and stop jobs", "logs:read": "Read logs", "artifacts:read": "Download artifacts" };
type TokenState = "ACTIVE" | "REVOKED" | "EXPIRED";
const tokenState = (token: { revoked_at?: string; expires_at?: string }): TokenState => token.revoked_at ? "REVOKED" : token.expires_at && Date.parse(token.expires_at) <= Date.now() ? "EXPIRED" : "ACTIVE";

export function Tokens() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["tokens"], queryFn: api.tokens });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [expiry, setExpiry] = useState("");
  const [scopes, setScopes] = useState<string[]>([]);
  const [secret, setSecret] = useState("");
  const [revoking, setRevoking] = useState<{ id: string; name: string }>();
  const create = useMutation({ mutationFn: () => api.createToken(name, scopes, expiry ? new Date(expiry + "T23:59:59Z").toISOString() : undefined), onSuccess: result => { setSecret(result.token); queryClient.invalidateQueries({ queryKey: ["tokens"] }); toast.success("Personal access token created"); }, onError: (error: Error) => toast.error(error.message) });
  const revoke = useMutation({ mutationFn: api.revokeToken, onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["tokens"] }); toast.success("Personal access token revoked"); }, onError: (error: Error) => toast.error(error.message) });
  const close = () => { setOpen(false); setName(""); setExpiry(""); setScopes([]); setSecret(""); };
  const createControl = <Dialog open={open} onOpenChange={value => value ? setOpen(true) : close()}><DialogTrigger asChild><Button size="sm"><Plus className="size-4"/>New token</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>{secret ? "Copy your token" : "Create personal access token"}</DialogTitle><DialogDescription>{secret ? "This secret is shown once. Store it securely before closing." : "Grant only the scopes this automation needs."}</DialogDescription></DialogHeader>{secret ? <div className="flex items-center gap-2"><code className="min-w-0 flex-1 break-all rounded-md bg-muted p-3 text-xs">{secret}</code><Button size="icon" variant="outline" onClick={() => navigator.clipboard.writeText(secret).then(() => toast.success("Token copied"))}><Copy className="size-4"/><span className="sr-only">Copy token</span></Button></div> : <div className="space-y-4"><div><Label htmlFor="token-name">Name</Label><Input id="token-name" value={name} onChange={event => setName(event.target.value)} placeholder="Local CLI"/></div><div><Label htmlFor="token-expiry">Expires on</Label><Input id="token-expiry" type="date" value={expiry} onChange={event => setExpiry(event.target.value)}/></div><fieldset className="space-y-2"><legend className="text-sm font-medium">Scopes</legend>{(query.data?.available_scopes ?? Object.keys(scopeLabels)).map(scope => <label key={scope} className="flex cursor-pointer items-center gap-3 rounded-md border p-3 text-sm"><input type="checkbox" checked={scopes.includes(scope)} onChange={() => setScopes(current => current.includes(scope) ? current.filter(value => value !== scope) : [...current, scope])}/><span><span className="font-medium">{scopeLabels[scope] ?? scope}</span><span className="ml-2 font-mono text-xs text-muted-foreground">{scope}</span></span></label>)}</fieldset></div>}<DialogFooter>{secret ? <Button onClick={close}><Check className="size-4"/>Done</Button> : <Button disabled={!name.trim() || scopes.length === 0 || create.isPending} onClick={() => create.mutate()}>Create token</Button>}</DialogFooter></DialogContent></Dialog>;
  return <><div className="overflow-hidden rounded-md border bg-card"><Table>
    <TableHeader><TableRow><TableHead>Name</TableHead><TableHead className="hidden lg:table-cell">Scopes</TableHead><TableHead className="hidden md:table-cell">Last used</TableHead><TableHead className="hidden md:table-cell">Expires</TableHead><TableHead className="hidden sm:table-cell">Status</TableHead><TableHead className="text-right">{createControl}</TableHead></TableRow></TableHeader>
    <TableBody>
      {(query.data?.items ?? []).map(token => { const state = tokenState(token); return <TableRow key={token.id} className={state === "ACTIVE" ? undefined : "text-muted-foreground"}>
        <TableCell><div className="flex items-center gap-2 font-medium"><KeyRound className="size-4 shrink-0 text-muted-foreground"/>{token.name}</div><code className="text-xs text-muted-foreground">{token.prefix}…</code></TableCell>
        <TableCell className="hidden max-w-sm lg:table-cell"><div className="flex flex-wrap gap-1">{token.scopes.map(scope => <Badge key={scope} variant="outline" className="font-normal" title={scope}>{scopeLabels[scope] ?? scope}</Badge>)}</div></TableCell>
        <TableCell className="hidden md:table-cell"><TimeAgo value={token.last_used_at}/></TableCell>
        <TableCell className="hidden md:table-cell">{token.expires_at ? new Date(token.expires_at).toLocaleDateString() : "Never"}</TableCell>
        <TableCell className="hidden sm:table-cell"><StatusBadge status={state}/></TableCell>
        <TableCell className="text-right"><Button variant="ghost" size="icon" title="Revoke token" disabled={Boolean(token.revoked_at) || revoke.isPending} onClick={() => setRevoking(token)}><Trash2 className="size-4"/><span className="sr-only">Revoke {token.name}</span></Button></TableCell>
      </TableRow>; })}
      <TableState query={query} count={query.data?.items.length ?? 0} columns={6} name="tokens" empty={<EmptyState icon={KeyRound} title="No tokens yet" description="Create one to use JobDock from the command line or a script." action={<Button size="sm" onClick={() => setOpen(true)}><Plus className="size-4"/>New token</Button>}/>}/>
    </TableBody></Table></div>
    <AlertDialog open={Boolean(revoking)} onOpenChange={value => !value && setRevoking(undefined)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Revoke {revoking?.name}?</AlertDialogTitle><AlertDialogDescription>Anything using this token loses access right away. A revoked token cannot be restored.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => { if (revoking) revoke.mutate(revoking.id); setRevoking(undefined); }}>Revoke token</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </>;
}
