import { expect, it } from "vitest";
import type { Node } from "@/types";
import { createNewJobSchema, jobCommand, jobSpecFromValues, newJobDefaults, newJobSchema, type NewJobValues } from "./new-job";

const valid = (): NewJobValues => ({ ...newJobDefaults(), mode: "OCI", name: "Test job", image: "python:3.13" });
const pair = (key: string, value = "value") => ({ id: key, key, value });
function paths(values: unknown, schema = newJobSchema) {
  const result = schema.safeParse(values);
  expect(result.success).toBe(false);
  return result.success ? [] : result.error.issues.map(issue => issue.path.join("."));
}
const node: Node = { id: "node-a", name: "A", status: "OFFLINE", agent_version: "test", architecture: "amd64", docker_version: "test", cpu_total_millis: 1, cpu_allocated_millis: 1, memory_total_bytes: 1, memory_allocated_bytes: 1, workspace_free_bytes: 0, labels: { zone: "lab" }, capabilities: [], cpu_packages: [{ id: "0", model: "CPU", logical_cpus: [0], total_millis: 1, allocated_millis: 1, physical_cores: 1 }], gpus: [{ uuid: "gpu-a", model: "GPU", vram_bytes: 1, allocated: true }], gpu_discovery: { status: "available" }, last_heartbeat: "" };

it("creates independent defaults and validates all three execution modes", () => {
  const a = newJobDefaults(), b = newJobDefaults();
  a.resources.gpu.uuids.push("changed");
  expect(b.resources.gpu.uuids).toEqual([]);
  expect(newJobSchema.safeParse(valid()).success).toBe(true);
  for (const mode of ["AUTO", "DOCKERFILE"] as const) {
    expect(newJobSchema.safeParse({ ...valid(), mode, image: "", source: new File(["x"], "app.zip") }).success).toBe(true);
    expect(paths({ ...valid(), mode })).toContain("source");
  }
  expect(paths({ ...valid(), mode: "invalid" })).toContain("mode");
});

it("enforces server byte limits on names, image and command", () => {
  expect(paths({ ...valid(), name: "é".repeat(61) })).toContain("name");
  expect(newJobSchema.safeParse({ ...valid(), name: "é".repeat(60) }).success).toBe(true);
  expect(newJobSchema.safeParse({ ...valid(), mode: "AUTO", name: "éé", source: new File(["x"], "app.zip") }).success).toBe(true);
  expect(paths({ ...valid(), name: "ab" })).toContain("name");
  expect(paths({ ...valid(), image: " " })).toContain("image");
  expect(paths({ ...valid(), image: "é".repeat(257) })).toContain("image");
  expect(paths({ ...valid(), command: Array(129).fill("arg").join(" ") })).toContain("command");
  expect(paths({ ...valid(), command: "é".repeat(4097) })).toContain("command");
  expect(newJobSchema.safeParse({ ...valid(), command: "é".repeat(4096) }).success).toBe(true);
  expect(jobCommand('python "hello world" ""')).toEqual(["python", "hello world", ""]);
});

it.each([0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])("rejects invalid CPU and memory %s", value => {
  for (const key of ["cpu_millis", "memory_bytes"] as const) expect(paths({ ...valid(), resources: { ...valid().resources, [key]: value } })).toContain(`resources.${key}`);
});

it.each([-1, 0.5, NaN, Infinity])("rejects invalid GPU numbers %s", value => {
  for (const key of ["count", "min_vram_bytes"] as const) expect(paths({ ...valid(), resources: { ...valid().resources, gpu: { count: 0, min_vram_bytes: 0, [key]: value } } })).toContain(`resources.gpu.${key}`);
});

it("requires explicit GPU and CPU selections to pin a node", () => {
  const values = valid();
  values.resources.gpu = { count: 1, min_vram_bytes: 0, uuids: ["gpu-a"] };
  expect(paths(values)).toContain("targetNodeId");
  values.targetNodeId = "node-a";
  expect(newJobSchema.safeParse(values).success).toBe(true);
  values.resources.gpu.count = 2;
  expect(paths(values)).toContain("resources.gpu.count");
  values.resources.gpu.uuids = ["gpu-a", "gpu-a"];
  expect(paths(values)).toContain("resources.gpu.uuids.1");
  values.resources.gpu.uuids = ["", "gpu-a"];
  expect(paths(values)).toContain("resources.gpu.uuids.0");
  expect(paths({ ...valid(), resources: { ...valid().resources, cpu_package_id: "0" } })).toContain("targetNodeId");
});

it("checks hardware ownership and selectors, without blocking queued requests", () => {
  const schema = createNewJobSchema({ nodes: [node] }), values = valid();
  values.targetNodeId = node.id;
  values.resources.cpu_package_id = "0";
  values.resources.gpu = { count: 1, min_vram_bytes: 0, uuids: ["gpu-a"] };
  values.selectors = [pair("zone", "lab")];
  // Offline, occupied and smaller than the request is still valid for queuing.
  expect(schema.safeParse(values).success).toBe(true);
  expect(paths({ ...values, targetNodeId: "missing" }, schema)).toContain("targetNodeId");
  expect(paths({ ...values, selectors: [pair("zone", "other")] }, schema)).toContain("selectors.0.value");
  expect(paths({ ...values, resources: { ...values.resources, cpu_package_id: "missing" } }, schema)).toContain("resources.cpu_package_id");
  expect(paths({ ...values, resources: { ...values.resources, gpu: { ...values.resources.gpu, uuids: ["other"] } } }, schema)).toContain("resources.gpu.uuids.0");
  expect(newJobSchema.safeParse(values).success).toBe(true);
  expect(paths(values, createNewJobSchema({ nodes: [] }))).toContain("targetNodeId");
});

it.each(["env", "labels", "selectors"] as const)("rejects duplicate/missing keys in %s but allows blank draft rows", key => {
  expect(paths({ ...valid(), [key]: [pair("key"), pair(" key ")] })).toContain(`${key}.1.key`);
  expect(paths({ ...valid(), [key]: [pair("", "value")] })).toContain(`${key}.0.key`);
  expect(newJobSchema.safeParse({ ...valid(), [key]: [pair("", ""), pair("", "")] }).success).toBe(true);
});

it.each(["JOBDOCK_TOKEN", "1INVALID", "invalid-key"])("rejects invalid environment/secret target %s", key => {
  expect(paths({ ...valid(), env: [pair(key)] })).toContain("env.0.key");
  expect(paths({ ...valid(), secretRefs: [{ name: "secret", target: key, mode: "env" }] })).toContain("secretRefs.0.target");
});

it("validates secret rows and known registry credentials", () => {
  expect(paths({ ...valid(), secretRefs: [{ name: "", target: "", mode: "file" }] })).toContain("secretRefs.0.name");
  for (const target of ["", ".", "..", "../token", "path/token", "path\\token", "nul\0", "é".repeat(128)]) {
    expect(paths({ ...valid(), secretRefs: [{ name: "secret", target, mode: "file" }] })).toContain("secretRefs.0.target");
  }
  const schema = createNewJobSchema({ secrets: [{ name: "secret", id: "s", kind: "opaque", created_at: "" }, { name: "registry", id: "r", kind: "registry", created_at: "" }] });
  expect(schema.safeParse({ ...valid(), registry: "registry", secretRefs: [{ name: "secret", target: "token.json", mode: "file" }] }).success).toBe(true);
  expect(paths({ ...valid(), registry: "secret" }, schema)).toContain("registry");
  expect(paths({ ...valid(), registry: "registry", image: "jobdock://build/ref" }, schema)).toContain("registry");
  expect(paths({ ...valid(), secretRefs: [{ name: "missing", target: "TOKEN", mode: "env" }] }, schema)).toContain("secretRefs.0.name");
});

it("validates input identities and preserves real files for multipart submission", () => {
  const file = new File([], "empty.txt");
  expect(newJobSchema.parse({ ...valid(), inputFiles: [file] }).inputFiles[0]).toBe(file);
  expect(paths({ ...valid(), inputFiles: [{}] })).toContain("inputFiles.0");
  for (const name of ["../x", "/x", "a//x", "a/./x", "a/../x"]) expect(paths({ ...valid(), inputFiles: [new File(["x"], name)] })).toContain("inputFiles.0");
  expect(paths({ ...valid(), inputFiles: [new File([], "a\\b"), new File([], "a/b")] })).toContain("inputFiles.1");
  expect(paths({ ...valid(), inputFiles: Array.from({ length: 1025 }, (_, i) => new File([], `${i}.txt`)) })).toContain("inputFiles");
  const nested = new File([], "file.txt");
  Object.defineProperty(nested, "webkitRelativePath", { value: "../file.txt" });
  expect(paths({ ...valid(), inputFiles: [nested] })).toContain("inputFiles.0");
});

it.each(["../Dockerfile", "/Dockerfile", "a/../Dockerfile", "C:docker", "a\\docker", "x".repeat(513)])("rejects unsafe Dockerfile path %s", dockerfilePath => {
  expect(paths({ ...valid(), mode: "DOCKERFILE", source: new File(["x"], "app.zip"), dockerfilePath })).toContain("dockerfilePath");
});

it("serializes validated values without UI fields or silently dropping secrets", () => {
  const values = newJobSchema.parse({ ...valid(), name: " Test job ", image: " python:3.13 ", command: 'python "hello world"', workdir: "/work", env: [pair(" MODEL ", " demo "), pair("", "")], registry: "reg", secretRefs: [{ name: "token", target: "TOKEN", mode: "env" }] });
  const spec = jobSpecFromValues(values);
  expect(spec).toMatchObject({ name: "Test job", image: "python:3.13", command: ["python", "hello world"], working_directory: "/work", environment: { MODEL: " demo " }, registry_secret: "reg", secret_refs: [{ name: "token", target: "TOKEN", mode: "env" }] });
  expect(spec).not.toHaveProperty("source");
  const managed = newJobSchema.parse({ ...values, mode: "AUTO", source: new File(["x"], "app.zip") });
  expect(() => jobSpecFromValues(managed)).toThrow("completed managed build");
  expect(jobSpecFromValues(managed, "jobdock://build/ref").registry_secret).toBeUndefined();
});
