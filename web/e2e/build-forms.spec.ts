import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { installFixtures, job, now } from "./ui-fixtures";

const archive = { name: "project.zip", mimeType: "application/zip", buffer: Buffer.from("source fixture") };
const managedImage = "jobdock://build/build-1@sha256:" + "a".repeat(64);
async function fixtures(page: Page) {
  const unexpected = await installFixtures(page), errors: string[] = [], uploads: Record<string, string>[] = [], jobs: Record<string, unknown>[] = [];
  let fail = false, confirms = 0, release: (() => void) | undefined;
  let build = { id: "build-1", owner_id: "user-1", name: "Build fixture", mode: "RAILPACK", status: "ANALYZING", source: { filename: archive.name, size: archive.buffer.length, sha256: "a".repeat(64) }, artifact_available: false, created_at: now, version: 1 };
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/v1/capabilities", route => route.fulfill({ json: { source_builds: { enabled: true } } }));
  await page.route("**/api/v1/secrets", route => route.fulfill({ json: { items: [{ id: "registry-1", name: "private-registry", kind: "registry", created_at: now }] } }));
  await page.route("**/api/v1/builds", async route => {
    if (route.request().method() !== "POST") { await route.fallback(); return; }
    const body = route.request().postDataBuffer()!.toString();
    const metadata = JSON.parse(body.match(/name="metadata"\r\n\r\n([^\r]+)\r\n/)![1]);
    expect(body).toContain('filename="project.zip"');
    expect(body).toContain("source fixture");
    uploads.push(metadata);
    await new Promise<void>(resolve => { release = resolve; });
    if (fail) { await route.fulfill({ status: 503, json: { code: "unavailable", detail: "Builder temporarily unavailable" } }); return; }
    build = { ...build, ...metadata, status: metadata.mode === "RAILPACK" ? "ANALYZING" : "CREATED" };
    await route.fulfill({ json: build });
  });
  await page.route("**/api/v1/builds/build-1", route => route.fulfill({ json: build }));
  await page.route("**/api/v1/builds/build-1/plan", route => route.fulfill({ json: { build_id: build.id, provider: "python", runtime: "3.13", package_manager: "pip", entrypoint: "python main.py", railpack_version: "fixture", plan: {}, info: {}, created_at: now, confirmed_at: confirms ? now : undefined } }));
  await page.route("**/api/v1/builds/build-1/confirm", async route => {
    confirms++;
    build = { ...build, status: "SUCCEEDED", artifact_available: true };
    await route.fulfill({ json: { ...build, artifact_reference: managedImage, oci_digest: "sha256:" + "a".repeat(64) } });
  });
  await page.route("**/api/v1/jobs", async route => {
    if (route.request().method() !== "POST") { await route.fallback(); return; }
    jobs.push(route.request().postDataJSON());
    await route.fulfill({ json: job });
  });
  return { unexpected, errors, uploads, jobs, fail: (value: boolean) => { fail = value; }, release: () => release!(), confirms: () => confirms };
}

for (const [device, viewport] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]] as const) {
  test(`Build form standalone ${device}`, { tag: device === "desktop" ? "@dark" : [] }, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    const fixture = await fixtures(page);
    await page.goto("/builds/new");
    const name = page.getByLabel("Build name", { exact: true }), source = page.getByLabel("Project archive", { exact: true });
    const submit = page.getByRole("button", { name: "Analyze project", exact: true });
    await expect(name).toBeFocused();
    await submit.click();
    await expect(name).toHaveAccessibleDescription("Build name must contain between 3 and 120 characters.");
    await expect(name).toBeFocused();
    await name.fill(" Build fixture ");
    await source.setInputFiles({ ...archive, buffer: Buffer.from("") });
    await submit.click();
    await expect(source).toHaveAccessibleDescription(/Project archive cannot be empty/);
    expect(fixture.uploads).toHaveLength(0);
    await source.setInputFiles(archive);
    fixture.fail(true);
    await name.press("Enter");
    await expect.poll(() => fixture.uploads.length).toBe(1);
    await expect(submit).toBeDisabled();
    await expect(source).toBeDisabled();
    await page.keyboard.press("Enter");
    expect(fixture.uploads).toHaveLength(1);
    fixture.release();
    await expect(page.getByRole("alert")).toHaveText("Builder temporarily unavailable");
    await expect(name).toHaveValue(" Build fixture ");
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({ path: info.outputPath("build-error.png"), fullPage: true });
    fixture.fail(false);
    await submit.click();
    await expect.poll(() => fixture.uploads.length).toBe(2);
    fixture.release();
    await expect(page.getByRole("heading", { name: "Detected configuration" })).toBeVisible();
    expect(fixture.uploads[1]).toEqual({ name: "Build fixture", mode: "RAILPACK" });
    expect(fixture.confirms()).toBe(0);
    await page.getByRole("button", { name: "Confirm build plan" }).click();
    await expect.poll(fixture.confirms).toBe(1);
    expect(fixture.errors).toEqual([]);
    expect(fixture.unexpected).toEqual([]);
  });

  for (const mode of ["AUTO", "DOCKERFILE", "OCI"] as const) {
    test(`Build source ${mode} ${device}`, { tag: device === "desktop" ? "@dark" : [] }, async ({ page }, info) => {
      await page.setViewportSize(viewport);
      const fixture = await fixtures(page);
      await page.goto("/jobs/new");
      const name = page.getByLabel("Job name", { exact: true });
      await name.fill("Build fixture");
      const next = page.getByRole("button", { name: "Continue", exact: true });
      if (mode === "OCI") {
        await page.getByRole("button", { name: /^OCI image/ }).click();
        await next.click();
        await expect(page.getByLabel("OCI image", { exact: true })).toHaveAccessibleDescription("OCI image is required");
        await page.getByLabel("OCI image", { exact: true }).fill("python:3.13");
        await page.getByLabel("Registry credential").selectOption("private-registry");
        await next.click();
      } else {
        if (mode === "DOCKERFILE") await page.getByRole("button", { name: /^Dockerfile Build/ }).click();
        await next.click();
        await expect(page.getByLabel("Project archive", { exact: true })).toHaveAccessibleDescription(/Select a project archive/);
        await page.getByLabel("Project archive", { exact: true }).setInputFiles(archive);
        if (mode === "DOCKERFILE") {
          await page.getByLabel("Build context").fill("");
          await next.click();
          await expect(page.getByLabel("Build context")).toHaveAccessibleDescription(/Build context is required/);
          await page.getByLabel("Build context").fill("services/api");
          await page.getByLabel("Dockerfile path").fill("docker/api.Dockerfile");
          await page.getByRole("button", { name: /^OCI image/ }).click();
          await page.getByRole("button", { name: /^Dockerfile Build/ }).click();
          await expect(page.getByLabel("Build context")).toHaveValue("services/api");
        }
        fixture.fail(true);
        await next.click();
        await expect.poll(() => fixture.uploads.length).toBe(1);
        await expect(name).toBeDisabled();
        fixture.release();
        await expect(page.getByRole("alert")).toHaveText("Builder temporarily unavailable");
        fixture.fail(false);
        await next.click();
        await expect.poll(() => fixture.uploads.length).toBe(2);
        fixture.release();
        expect(fixture.confirms()).toBe(0);
        if (mode === "AUTO") {
          await expect(page.getByText("Detected by Railpack")).toBeVisible();
          await name.fill("Changed fixture");
          await expect(page.getByText("Detected by Railpack")).toHaveCount(0);
          await next.click();
          await expect.poll(() => fixture.uploads.length).toBe(3);
          fixture.release();
          await page.getByRole("button", { name: "Use detected plan" }).click();
        }
        expect(fixture.uploads.at(-1)).toEqual(mode === "AUTO" ? { name: "Changed fixture", mode: "RAILPACK" } : { name: "Build fixture", mode: "DOCKERFILE", context_path: "services/api", dockerfile_path: "docker/api.Dockerfile" });
      }
      await expect(page.getByLabel("CPU cores value")).toBeVisible();
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await expect(name).toHaveValue(mode === "AUTO" ? "Changed fixture" : "Build fixture");
      const execution = page.getByRole("region", { name: "Execution", exact: true });
      await expect(execution).toHaveCSS("opacity", "1");
      await expect.poll(() => execution.evaluate(panel => Math.abs(panel.getBoundingClientRect().height - panel.parentElement!.getBoundingClientRect().height))).toBeLessThan(1);
      await page.screenshot({ path: info.outputPath("source.png"), fullPage: true });
      expect((await new AxeBuilder({ page }).include('section[aria-label="Execution"]').analyze()).violations).toEqual([]);
      await page.getByRole("button", { name: mode === "AUTO" ? "Use detected plan" : "Continue", exact: true }).click();
      await next.click();
      await page.getByRole("button", { name: mode === "OCI" ? "Create job" : "Build & Run", exact: true }).click();
      await expect.poll(() => fixture.jobs.length).toBe(1);
      expect(fixture.jobs[0]).toMatchObject({ image: mode === "OCI" ? "python:3.13" : managedImage });
      if (mode === "OCI") { expect(fixture.uploads).toHaveLength(0); expect(fixture.jobs[0].registry_secret).toBe("private-registry"); }
      expect(fixture.confirms()).toBe(mode === "OCI" ? 0 : 1);
      await expect(page).toHaveURL(/\/jobs\/job-1$/);
      expect(fixture.errors).toEqual([]);
      expect(fixture.unexpected).toEqual([]);
    });
  }
}
