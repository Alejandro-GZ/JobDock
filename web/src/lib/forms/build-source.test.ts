import { expect, it } from "vitest";
import { buildSourceDefaults, buildSourceSchema, newBuildDefaults, newBuildSchema } from "./build-source";

it("validates build names and trims the submitted name", () => {
  const source = new File(["source"], "app.zip");
  for (const name of ["", "ab", "x".repeat(121)]) expect(newBuildSchema.safeParse({ name, source }).success).toBe(false);
  expect(newBuildSchema.parse({ name: " app ", source }).name).toBe("app");
  expect(newBuildSchema.safeParse(newBuildDefaults).success).toBe(false);
});

it("requires a real, nonempty supported archive", () => {
  for (const source of [null, {}, new File([], "empty.zip"), new File(["x"], "bad.txt")]) {
    expect(newBuildSchema.safeParse({ name: "app", source }).success).toBe(false);
  }
  for (const name of ["app.zip", "APP.TAR.GZ", "app.tgz"]) {
    const source = new File(["x"], name);
    expect(newBuildSchema.parse({ name: "app", source }).source).toBe(source);
  }
});

it("validates only fields relevant to the selected mode", () => {
  const values = { ...buildSourceDefaults, name: "app", source: new File(["x"], "app.zip"), contextPath: "", dockerfilePath: "" };
  expect(buildSourceSchema.safeParse(values).success).toBe(true);
  const result = buildSourceSchema.safeParse({ ...values, mode: "DOCKERFILE" });
  expect(result.success).toBe(false);
  if (!result.success) expect(result.error.issues.map(issue => issue.path[0])).toEqual(["contextPath", "dockerfilePath"]);
  expect(buildSourceSchema.safeParse({ ...buildSourceDefaults, ...values, mode: "DOCKERFILE", contextPath: ".", dockerfilePath: "Dockerfile" }).success).toBe(true);
});

it("allows OCI without a source and preserves registry selection", () => {
  const values = { ...buildSourceDefaults, mode: "OCI", name: "x", image: "python:3.13", registry: "private-registry" };
  expect(buildSourceSchema.parse(values).registry).toBe("private-registry");
  expect(buildSourceSchema.safeParse({ ...values, image: " " }).success).toBe(false);
  expect(buildSourceSchema.safeParse({ ...values, name: " " }).success).toBe(false);
  expect(buildSourceSchema.safeParse({ ...values, mode: "unknown" }).success).toBe(false);
});
