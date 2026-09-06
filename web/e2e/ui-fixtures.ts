import type { Page } from "@playwright/test";
import type { Build, Job, JobAttempt, Node, User } from "../src/types";

export const now = "2026-08-29T12:00:00Z";
const user: User = { id: "user-1", username: "baseline-admin", role: "admin", created_at: now };
const build: Build = { id: "build-1", owner_id: user.id, name: "Training image", mode: "DOCKERFILE", status: "SUCCEEDED", source: { filename: "training.zip", size: 2048, sha256: "a".repeat(64) }, artifact_available: true, created_at: now, version: 1 };
export const job: Job = { id: "job-1", owner_id: user.id, attempt_id: "attempt-1", assigned_node_id: "node-1", status: "SUCCEEDED", desired_status: "SUCCEEDED", observed_status: "SUCCEEDED", created_at: now, started_at: now, finished_at: now, version: 1, spec: { name: "Training", image: "python:3.13", command: ["python", "train.py"], environment: {}, secret_refs: [], resources: { cpu_millis: 2000, memory_bytes: 2147483648, gpu: { count: 0, min_vram_bytes: 0 } }, labels: {}, node_selector: {} } };
const attempt: JobAttempt = { id: "attempt-1", job_id: job.id, node_id: "node-1", attempt_number: 1, status: "SUCCEEDED", exit_code: 0, outputs: [], created_at: now, started_at: now, finished_at: now };
export const node: Node = { id: "node-1", name: "CPU worker", status: "ONLINE", agent_version: "0.1", architecture: "amd64", docker_version: "29", cpu_total_millis: 8000, cpu_allocated_millis: 0, memory_total_bytes: 17179869184, memory_allocated_bytes: 0, workspace_free_bytes: 85899345920, labels: {}, capabilities: [], cpu_packages: [], gpus: [], gpu_discovery: { status: "disabled" }, last_heartbeat: now };
const dashboard = { id: "dashboard-1", name: "Training dashboard", sort_order: 0, is_default: true, created_at: now, updated_at: now, schema_version: 1, compatibility: "compatible", widgets: [{ id: "records", type: "data_grid", title: "Predictions", grid_columns: 12, size: { columns: 12, rows: 8 }, position: { x: 0, y: 0 }, sources: [{ kind: "table", name: "predictions" }] }] };

/** Fail closed: new API dependencies must be added deliberately. No real backend writes. */
export async function installFixtures(page: Page) {
  const unexpected: string[] = [];
  await page.clock.setFixedTime(new Date(now));
  await page.route("**/api/v1/**", async route => {
    const request = route.request(), path = new URL(request.url()).pathname.replace("/api/v1", "");
    if (path.endsWith("/stream")) { await route.fulfill({ contentType: "text/event-stream", body: ": baseline\n\n" }); return; }
    const responses: Record<string, unknown> = {
      "/auth/me": { user, csrf_token: "baseline" }, "/auth/setup": { required: false, enabled: false },
      "/capabilities": { source_builds: { enabled: false, reason: "Baseline uses OCI images" } },
      "/jobs": { items: [job] }, "/jobs/job-1": job, "/jobs/job-1/attempts": { items: [attempt] },
      "/jobs/telemetry-summaries": { cursor: 0, items: [] },
      "/nodes": { items: [node] }, "/nodes/node-1": { node, usage: { cpu_observed_millis: 0, memory_observed_bytes: 0, gpu_memory_observed_bytes: 0, observed_allocation_count: 0 }, allocations: [] },
      "/builds": { items: [build] }, "/builds/build-1": build,
      "/secrets": { items: [] }, "/users": { items: [user] }, "/audit": { items: [] }, "/auth/tokens": { items: [], available_scopes: ["jobs:read"] },
      "/jobs/job-1/dashboards": { items: [dashboard], active_dashboard_id: dashboard.id, default_dashboard_id: dashboard.id },
      "/jobs/job-1/dashboards/dashboard-1": dashboard,
      "/jobs/job-1/observability/catalog": { attempt_id: attempt.id, items: [{ name: "predictions", type: "table", observed: true, declared: true }], phases: [] },
      "/jobs/job-1/metrics/catalog": { items: [] }, "/jobs/job-1/metrics": { cursor: 0, series: [] }, "/jobs/job-1/resources": { cursor: 0, points: [] },
      "/jobs/job-1/progress": { attempt_id: attempt.id, milestones: [], reached: [] },
      "/jobs/job-1/tables": { attempt_id: attempt.id, name: "predictions", subtype: "table", columns: [{ name: "label", type: "string" }, { name: "score", type: "number" }], items: [{ cursor: 1, timestamp: now, values: { label: "cat", score: 0.95 } }, { cursor: 2, timestamp: now, values: { label: "dog", score: 0.82 } }], total: 2 },
    };
    for (const suffix of ["events", "checkpoints", "matrices", "distributions", "dashboard/templates/matches"]) responses[`/jobs/job-1/${suffix}`] = { items: [] };
    responses["/dashboard/templates"] = { items: [] };
    if (path === "/builds/build-1/logs") { await route.fulfill({ body: "Build complete\n" }); return; }
    if (request.method() !== "GET" || !(path in responses)) { unexpected.push(`${request.method()} ${path}`); await route.fulfill({ status: 501, json: { detail: "Unmocked baseline request" } }); return; }
    await route.fulfill({ json: responses[path] });
  });
  return unexpected;
}
