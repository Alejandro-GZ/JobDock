import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api";
import { AppShell } from "@/components/app-shell";
import { JobNotifications } from "@/components/job-notifications";

const Dashboard = lazy(() => import("@/views/dashboard").then(module => ({ default: module.Dashboard })));
const Setup = lazy(() => import("@/views/setup").then(module => ({ default: module.Setup })));
const Login = lazy(() => import("@/views/login").then(module => ({ default: module.Login })));
const Jobs = lazy(() => import("@/views/jobs").then(module => ({ default: module.Jobs })));
const Builds = lazy(() => import("@/views/builds").then(module => ({ default: module.Builds })));
const NewBuild = lazy(() => import("@/views/new-build").then(module => ({ default: module.NewBuild })));
const BuildDetail = lazy(() => import("@/views/build-detail").then(module => ({ default: module.BuildDetail })));
const JobDetail = lazy(() => import("@/views/job-detail").then(module => ({ default: module.JobDetail })));
const NewJob = lazy(() => import("@/views/new-job").then(module => ({ default: module.NewJob })));
const Nodes = lazy(() => import("@/views/nodes").then(module => ({ default: module.Nodes })));
const NodeDetail = lazy(() => import("@/views/node-detail").then(module => ({ default: module.NodeDetail })));
const Secrets = lazy(() => import("@/views/secrets").then(module => ({ default: module.Secrets })));
const Users = lazy(() => import("@/views/users").then(module => ({ default: module.Users })));
const Audit = lazy(() => import("@/views/audit").then(module => ({ default: module.Audit })));
const Tokens = lazy(() => import("@/views/tokens").then(module => ({ default: module.Tokens })));

export async function signOut(logout: () => Promise<void>, clear: () => void, reload: () => void = () => window.location.reload()) {
  try { await logout(); } finally { clear(); reload(); }
}

export function App() {
  const qc = useQueryClient(), me = useQuery({ queryKey: ["me"], queryFn: api.me, retry: false }), setup = useQuery({queryKey:["setup-status"],queryFn:api.setupStatus,retry:false});
  const loading = <div role="status" className="grid min-h-screen place-items-center text-sm text-muted-foreground">Loading JobDock…</div>;
  if (me.isPending || setup.isPending) return loading;
  if (!me.data && setup.data?.required) return <Suspense fallback={loading}><Setup status={setup.data} onComplete={()=>{void qc.invalidateQueries({queryKey:["me"]});void qc.invalidateQueries({queryKey:["setup-status"]})}}/></Suspense>;
  if (!me.data) return <Suspense fallback={loading}><Login onLogin={() => qc.invalidateQueries({ queryKey: ["me"] })}/></Suspense>;
  const logout = () => signOut(api.logout, () => qc.clear());
  return <><JobNotifications/><Routes><Route element={<AppShell user={me.data} onLogout={logout}/>}><Route index element={<Dashboard user={me.data}/>}/><Route path="jobs" element={<Jobs/>}/><Route path="jobs/new" element={<NewJob/>}/><Route path="jobs/:id" element={<JobDetail user={me.data}/>}/><Route path="builds" element={<Builds/>}/><Route path="builds/new" element={<NewBuild/>}/><Route path="builds/:id" element={<BuildDetail/>}/><Route path="nodes" element={<Nodes user={me.data}/>}/><Route path="nodes/:id" element={<NodeDetail user={me.data}/>}/><Route path="secrets" element={<Secrets/>}/><Route path="tokens" element={<Tokens/>}/>{me.data.role === "admin" && <><Route path="users" element={<Users/>}/><Route path="audit" element={<Audit/>}/></>}</Route><Route path="*" element={<Navigate to="/" replace/>}/></Routes></>;
}
