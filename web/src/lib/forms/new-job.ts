import { z } from "zod";
import type { JobSpec, Node, Secret } from "@/types";
import { inputPath } from "@/lib/job-inputs";
import { buildSourceDefaults, buildSourceSchema } from "./build-source";

const bytes = (value: string) => new TextEncoder().encode(value).length;
const environmentName = (value: string) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(value) && !value.startsWith("JOBDOCK_");
const safePath = (value: string) => value !== "" && !value.startsWith("/") && value.split("/").every(part => part !== "" && part !== "." && part !== "..");
// Preserve the wizard's existing argument splitting; this is not a shell parser.
export const jobCommand = (value: string) => value.trim() ? value.match(/(?:[^\s"]+|"[^"]*")+/g)?.map(arg => arg.replace(/^"|"$/g, "")) ?? [] : [];

function pairsSchema(environment = false) {
  return z.array(z.object({ id: z.string(), key: z.string(), value: z.string() })).superRefine((rows, context) => {
    const seen = new Set<string>();
    rows.forEach((row, index) => {
      const key = row.key.trim();
      const message = !key && row.value ? "Key is required" : key && seen.has(key) ? "Duplicate key"
        : environment && key && !environmentName(key) ? "Invalid or reserved environment variable name" : "";
      if (message) context.addIssue({ code: "custom", path: [index, "key"], message });
      if (key) seen.add(key);
    });
  });
}

export const jobResourcesSchema = z.object({
  cpu_millis: z.number().int().positive("CPU request must be positive"),
  memory_bytes: z.number().int().positive("Memory request must be positive"),
  cpu_package_id: z.string().optional(),
  gpu: z.object({ count: z.number().int().nonnegative(), min_vram_bytes: z.number().int().nonnegative(), uuids: z.array(z.string()) }),
});

const secretRefsSchema = z.array(z.object({ name: z.string().refine(value => Boolean(value.trim()), "Secret name is required"), target: z.string(), mode: z.enum(["file", "env"]) })).superRefine((refs, context) => {
  refs.forEach((ref, index) => {
    const valid = ref.mode === "env" ? environmentName(ref.target)
      : Boolean(ref.target) && bytes(ref.target) <= 255 && ![".", ".."].includes(ref.target) && !/[\/\\\0]/.test(ref.target);
    if (!valid) context.addIssue({ code: "custom", path: [index, "target"], message: ref.mode === "env" ? "Use a valid, non-reserved environment variable name" : "Use a safe secret filename of at most 255 bytes" });
  });
});

const inputFilesSchema = z.array(z.custom<File>(value => typeof File !== "undefined" && value instanceof File, "Select a valid input file")).max(1024, "At most 1024 input files are allowed").superRefine((files, context) => {
  const seen = new Set<string>();
  files.forEach((file, index) => {
    const path = inputPath(file);
    if (!safePath(path) || path.includes("\0")) context.addIssue({ code: "custom", path: [index], message: "Input files require safe relative paths" });
    if (seen.has(path)) context.addIssue({ code: "custom", path: [index], message: "Duplicate input path" });
    seen.add(path);
  });
});

const shape = buildSourceSchema.safeExtend({
  command: z.string().superRefine((value, context) => {
    const args = jobCommand(value);
    if (args.length > 128 || args.some(arg => bytes(arg) > 8192)) context.addIssue({ code: "custom", message: "Command allows at most 128 arguments of 8192 bytes each" });
  }),
  workdir: z.string(), memoryUnit: z.enum(["bytes", "KiB", "MiB", "GiB"]), resources: jobResourcesSchema, targetNodeId: z.string().optional(),
  env: pairsSchema(true), labels: pairsSchema(), selectors: pairsSchema(), secretRefs: secretRefsSchema, inputFiles: inputFilesSchema,
});

export type JobValidationContext = { nodes?: readonly Node[]; secrets?: readonly Secret[] };
export function createNewJobSchema(inventory: JobValidationContext = {}) {
  return shape.superRefine((values, context) => {
    const issue = (path: (string | number)[], message: string) => context.addIssue({ code: "custom", path, message });
    const length = bytes(values.name.trim());
    if (length < 3 || length > 120) issue(["name"], "Job name must contain between 3 and 120 bytes");
    if (values.mode === "OCI" && bytes(values.image.trim()) > 512) issue(["image"], "Image must not exceed 512 bytes");
    if (values.mode === "DOCKERFILE") {
      for (const key of ["contextPath", "dockerfilePath"] as const) {
        const path = values[key].trim();
        if (bytes(path) > 512 || /[\\:\0]/.test(path) || (!(key === "contextPath" && path === ".") && !safePath(path))) issue([key], "Use a clean path relative to the archive root (at most 512 bytes)");
      }
    }
    const gpu = values.resources.gpu;
    if ((gpu.uuids.length || values.resources.cpu_package_id) && !values.targetNodeId?.trim()) issue(["targetNodeId"], "Explicit hardware selection requires a target node");
    if (gpu.uuids.length && gpu.count !== gpu.uuids.length) issue(["resources", "gpu", "count"], "GPU count must match the selected UUIDs");
    const seen = new Set<string>();
    gpu.uuids.forEach((uuid, index) => {
      if (!uuid.trim() || seen.has(uuid)) issue(["resources", "gpu", "uuids", index], "GPU UUIDs must be nonempty and unique");
      seen.add(uuid);
    });
    const node = inventory.nodes?.find(node => node.id === values.targetNodeId);
    if (values.targetNodeId && inventory.nodes && !node) issue(["targetNodeId"], "The selected node is unavailable in the current inventory");
    if (node) {
      values.selectors.forEach((row, index) => {
        if (row.key.trim() && node.labels[row.key.trim()] !== row.value) issue(["selectors", index, "value"], "Selector does not match the selected node");
      });
      gpu.uuids.forEach((uuid, index) => { if (!node.gpus.some(gpu => gpu.uuid === uuid)) issue(["resources", "gpu", "uuids", index], "GPU does not belong to the selected node"); });
      if (values.resources.cpu_package_id && !node.cpu_packages.some(pkg => pkg.id === values.resources.cpu_package_id)) issue(["resources", "cpu_package_id"], "CPU package does not belong to the selected node");
    }
    if (values.mode === "OCI" && values.registry) {
      if (values.image.trim().startsWith("jobdock://")) issue(["registry"], "Managed images do not use registry credentials");
      if (inventory.secrets && !inventory.secrets.some(secret => secret.name === values.registry && secret.kind === "registry")) issue(["registry"], "Registry credential is unavailable or has the wrong kind");
    }
    if (inventory.secrets) values.secretRefs.forEach((ref, index) => {
      if (!inventory.secrets!.some(secret => secret.name === ref.name)) issue(["secretRefs", index, "name"], "Secret is unavailable");
    });
  });
}
export const newJobSchema = createNewJobSchema();
export type NewJobValues = z.infer<typeof newJobSchema>;
export function newJobDefaults(): NewJobValues {
  return { ...buildSourceDefaults, command: "", workdir: "", memoryUnit: "GiB", targetNodeId: "", resources: { cpu_millis: 1000, memory_bytes: 1024 ** 3, cpu_package_id: "", gpu: { count: 0, min_vram_bytes: 0, uuids: [] } }, env: [], labels: [], selectors: [], secretRefs: [], inputFiles: [] };
}

/** Convert validated form values; managed image resolution remains a remote operation. */
export function jobSpecFromValues(values: NewJobValues, managedImage?: string): JobSpec {
  const record = (rows: NewJobValues["env"]) => Object.fromEntries(rows.filter(row => row.key.trim()).map(row => [row.key.trim(), row.value]));
  const image = values.mode === "OCI" ? values.image.trim() : managedImage;
  if (!image) throw new Error("A completed managed build is required");
  return { name: values.name.trim(), image, command: jobCommand(values.command), working_directory: values.workdir || undefined,
    environment: record(values.env), labels: record(values.labels), node_selector: record(values.selectors),
    secret_refs: values.secretRefs, registry_secret: values.mode === "OCI" && values.registry ? values.registry : undefined,
    resources: { ...values.resources, cpu_package_id: values.resources.cpu_package_id || undefined }, target_node_id: values.targetNodeId || undefined };
}
