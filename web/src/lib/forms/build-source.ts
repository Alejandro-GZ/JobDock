import { z } from "zod";

const archive = z.custom<File | null>(value => value === null || value instanceof File);
export const newBuildSchema = z.object({
  name: z.string().trim().refine(value => {
    const length = new TextEncoder().encode(value).length;
    return length >= 3 && length <= 120;
  }, "Build name must contain between 3 and 120 characters."),
  source: archive.superRefine((file, context) => {
    const message = !file ? "Select a project archive." : !/\.(zip|tar\.gz|tgz)$/i.test(file.name)
      ? "Project source must be a .zip, .tar.gz, or .tgz archive." : file.size === 0 ? "Project archive cannot be empty." : "";
    if (message) context.addIssue({ code: "custom", message });
  }),
});
export const newBuildDefaults = { name: "", source: null };
export type NewBuildValues = z.infer<typeof newBuildSchema>;

// Only execution-source fields: resource and runtime schemas follow in point 16.
export const buildSourceSchema = z.object({
  name: z.string(), source: archive, mode: z.enum(["AUTO", "DOCKERFILE", "OCI"]),
  contextPath: z.string(), dockerfilePath: z.string(), image: z.string(), registry: z.string(),
}).superRefine((values, context) => {
  if (values.mode === "OCI") {
    if (!values.name.trim()) context.addIssue({ code: "custom", path: ["name"], message: "Job name is required" });
    if (!values.image.trim()) context.addIssue({ code: "custom", path: ["image"], message: "OCI image is required" });
    return;
  }
  const result = newBuildSchema.safeParse(values);
  if (!result.success) for (const issue of result.error.issues) context.addIssue({ code: "custom", path: issue.path, message: issue.message });
  if (values.mode === "DOCKERFILE") {
    if (!values.contextPath.trim()) context.addIssue({ code: "custom", path: ["contextPath"], message: "Build context is required." });
    if (!values.dockerfilePath.trim()) context.addIssue({ code: "custom", path: ["dockerfilePath"], message: "Dockerfile path is required." });
  }
});
export type BuildSourceValues = z.infer<typeof buildSourceSchema>;
export const buildSourceDefaults: BuildSourceValues = {
  ...newBuildDefaults, mode: "AUTO", contextPath: ".", dockerfilePath: "Dockerfile", image: "", registry: "",
};
