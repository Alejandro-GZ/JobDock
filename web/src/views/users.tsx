import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FormField } from "@/components/ui/form";
import { FieldError } from "@/components/ui/field";
import { setServerFormError } from "@/lib/form-errors";
import { createUserSchema, createUserDefaults, type CreateUserValues } from "@/lib/forms/create-user";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Plus, Users as UsersIcon } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import { TableState } from "@/components/async-state";
import { EmptyState } from "@/components/empty-state";
import { TimeAgo } from "@/components/time-ago";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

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
  return <div className="overflow-hidden rounded-md border bg-card"><Table>
    <TableHeader><TableRow><TableHead>User</TableHead><TableHead>Role</TableHead><TableHead className="hidden md:table-cell">Last seen</TableHead><TableHead className="hidden sm:table-cell">Jobs running</TableHead><TableHead className="hidden lg:table-cell">Created</TableHead><TableHead className="text-right">{createControl}</TableHead></TableRow></TableHeader>
    <TableBody>
      {(users.data ?? []).map(user => <TableRow key={user.id}>
        <TableCell><div className="flex items-center gap-2.5"><span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold uppercase text-primary">{user.username.slice(0, 2)}</span><div className="min-w-0"><p className="truncate font-medium">{user.username}</p><p className="font-mono text-xs text-muted-foreground">{user.id.slice(0, 12)}</p></div></div></TableCell>
        <TableCell><Badge variant={user.role === "admin" ? "default" : "outline"} className="capitalize">{user.role}</Badge></TableCell>
        <TableCell className="hidden md:table-cell"><TimeAgo value={user.last_seen_at}/></TableCell>
        <TableCell className="hidden sm:table-cell"><div className="flex items-center gap-2"><Activity className={`size-3.5 ${(user.jobs_running ?? 0) > 0 ? "text-emerald-500" : "text-muted-foreground"}`}/><span className="tabular-nums">{user.jobs_running ?? 0}</span></div></TableCell>
        <TableCell className="hidden lg:table-cell"><TimeAgo value={user.created_at}/></TableCell>
        <TableCell/>
      </TableRow>)}
      <TableState query={users} count={users.data?.length ?? 0} columns={6} name="users" empty={<EmptyState icon={UsersIcon} title="No users yet"/>}/>
    </TableBody></Table></div>;
}
