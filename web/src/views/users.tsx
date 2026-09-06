import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FormField } from "@/components/ui/form";
import { FieldError } from "@/components/ui/field";
import { setServerFormError } from "@/lib/form-errors";
import { createUserSchema, createUserDefaults, type CreateUserValues } from "@/lib/forms/create-user";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Plus } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { relative } from "@/lib/utils";

export function Users() {
  const [open, setOpen] = useState(false);
  const form = useForm<CreateUserValues>({ resolver: zodResolver(createUserSchema, undefined, { mode: "sync" }), defaultValues: createUserDefaults });
  const busy = form.formState.isSubmitting;
  const queryClient = useQueryClient();
  const users = useQuery({ queryKey: ["users"], queryFn: api.users, refetchInterval: 5000 });
  const close = () => { setOpen(false); form.reset(createUserDefaults); };
  const create = useMutation({
    mutationFn: ({ username, password, role }: CreateUserValues) => api.createUser(username, password, role),
    onSuccess: () => { toast.success("User created"); close(); queryClient.invalidateQueries({ queryKey: ["users"] }); },
  });
  const submit = async (values: CreateUserValues) => {
    form.clearErrors("root");
    try { await create.mutateAsync(values); }
    catch (error) { setServerFormError(error, form.setError, { invalid_username: "username", invalid_password: "password", invalid_role: "role" }); }
  };
  const createControl = <Dialog open={open} onOpenChange={value => { if (!busy) { if (value) setOpen(true); else close(); } }}>
    <DialogTrigger asChild><Button size="sm"><Plus className="size-4"/>New user</Button></DialogTrigger>
    <DialogContent><DialogHeader><DialogTitle>Create user</DialogTitle><DialogDescription className="sr-only">Create an account and choose its access role.</DialogDescription></DialogHeader>
      <form noValidate className="space-y-4" aria-busy={busy} onSubmit={event => { if (busy) { event.preventDefault(); return; } void form.handleSubmit(submit)(event); }}>
        <fieldset disabled={busy} className="space-y-4">
          <legend className="sr-only">New account details</legend>
          <FormField control={form.control} name="username" label="Username">{field => <Input {...field} autoFocus autoComplete="username" required/>}</FormField>
          <FormField control={form.control} name="password" label="Password">{field => <Input {...field} type="password" autoComplete="new-password" required/>}</FormField>
          <FormField control={form.control} name="role" label="Role">{field => <select {...field} className="mt-1 flex h-9 w-full rounded-md border bg-transparent px-3 text-sm"><option value="member">Member</option><option value="admin">Administrator</option></select>}</FormField>
        </fieldset>
        <FieldError>{form.formState.errors.root?.server?.message}</FieldError>
        <DialogFooter><Button type="submit" disabled={busy}>{busy ? "Creating…" : "Create user"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
  return <div className="overflow-hidden rounded-md border"><Table><TableHeader><TableRow><TableHead>User</TableHead><TableHead>Role</TableHead><TableHead>Last seen</TableHead><TableHead>Jobs running</TableHead><TableHead>Created</TableHead><TableHead className="text-right">{createControl}</TableHead></TableRow></TableHeader><TableBody>{(users.data ?? []).map(user => <TableRow key={user.id}><TableCell><div className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-full bg-muted text-xs font-semibold uppercase">{user.username.slice(0, 2)}</span><div><p className="font-medium">{user.username}</p><p className="font-mono text-[10px] text-muted-foreground">{user.id.slice(0, 12)}</p></div></div></TableCell><TableCell><Badge variant="outline" className="capitalize">{user.role}</Badge></TableCell><TableCell><span title={user.last_seen_at ? new Date(user.last_seen_at).toLocaleString() : "No recorded activity"}>{user.last_seen_at ? relative(user.last_seen_at) : "Never"}</span></TableCell><TableCell><div className="flex items-center gap-2"><Activity className={`size-3.5 ${(user.jobs_running ?? 0) > 0 ? "text-emerald-500" : "text-muted-foreground"}`}/><span className="tabular-nums">{user.jobs_running ?? 0}</span></div></TableCell><TableCell>{relative(user.created_at)}</TableCell><TableCell/></TableRow>)}</TableBody></Table></div>;
}
