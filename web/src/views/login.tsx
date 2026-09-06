import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Activity } from "lucide-react";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form";
import { FieldError } from "@/components/ui/field";
import { setServerFormError } from "@/lib/form-errors";
import { loginDefaults, loginSchema, type LoginValues } from "@/lib/forms/login";

export function Login({ onLogin }: { onLogin: () => void | Promise<void> }) {
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema, undefined, { mode: "sync" }),
    defaultValues: loginDefaults,
  });
  const login = useMutation({ mutationFn: ({ username, password }: LoginValues) => api.login(username, password) });
  const busy = form.formState.isSubmitting;
  const submit = async (values: LoginValues) => {
    form.clearErrors("root");
    try {
      await login.mutateAsync(values);
      await onLogin();
    } catch (error) {
      setServerFormError(error instanceof Error ? error : new Error("Sign in failed"), form.setError);
    }
  };
  return <main className="grid min-h-screen place-items-center bg-muted/30 p-4">
    <form noValidate aria-busy={busy} onSubmit={event => {
      if (busy) { event.preventDefault(); return; }
      void form.handleSubmit(submit)(event);
    }} className="w-full max-w-sm space-y-5 rounded-lg border bg-background p-6 shadow-sm">
      <div className="flex items-center gap-2"><Activity className="size-5 text-primary"/><h1 className="text-lg font-semibold">Sign in to JobDock</h1></div>
      <FormField control={form.control} name="username" label="Username">
        {field => <Input {...field} autoFocus autoComplete="username" required disabled={busy}/>}
      </FormField>
      <FormField control={form.control} name="password" label="Password">
        {field => <Input {...field} type="password" autoComplete="current-password" required disabled={busy}/>}
      </FormField>
      <FieldError>{form.formState.errors.root?.server?.message}</FieldError>
      <Button type="submit" className="w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
    </form>
  </main>;
}
