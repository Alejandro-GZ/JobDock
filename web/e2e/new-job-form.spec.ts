import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { installFixtures, job, node, now } from "./ui-fixtures";

for (const [device, viewport] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]] as const) {
  test(`New Job form arrays and retry ${device}`, { tag: device === "desktop" ? "@dark" : [] }, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    const unexpected = await installFixtures(page), errors: string[] = [], posts: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    const hardware = { ...node, labels: { zone: "lab" }, cpu_packages: [{ id: "0", model: "Fixture CPU", logical_cpus: [0, 1], physical_cores: 2, total_millis: 8000, allocated_millis: 0 }], gpus: [{ uuid: "gpu-fixture", model: "Fixture GPU", vram_bytes: 8 * 1024 ** 3, allocated: false }] };
    await page.route("**/api/v1/nodes", route => route.fulfill({ json: { items: [hardware] } }));
    await page.route("**/api/v1/secrets", route => route.fulfill({ json: { items: [{ id: "secret-1", name: "token", kind: "opaque", created_at: now }] } }));
    let release: (() => void) | undefined, fail = true;
    await page.route("**/api/v1/jobs", async route => {
      if (route.request().method() !== "POST") { await route.fallback(); return; }
      posts.push(route.request().postDataBuffer()!.toString());
      await new Promise<void>(resolve => { release = resolve; });
      await route.fulfill(fail ? { status: 503, json: { detail: "Please retry the job" } } : { json: job });
    });
    await page.goto("/jobs/new");
    await page.getByLabel("Job name", { exact: true }).fill("Array job");
    await page.getByLabel("OCI image", { exact: true }).fill("python:3.13");
    await page.getByLabel("Command", { exact: true }).fill('python "hello world"');
    await page.getByLabel("Working directory", { exact: true }).fill("/work");
    await page.getByLabel("Runtime input files").setInputFiles([
      { name: "remove.txt", mimeType: "text/plain", buffer: Buffer.from("remove") },
      { name: "keep.txt", mimeType: "text/plain", buffer: Buffer.from("keep payload") },
    ]);
    await page.getByRole("button", { name: "Remove remove.txt", exact: true }).click();
    const next = page.getByRole("button", { name: "Continue", exact: true });
    await next.click();
    await page.getByLabel("Memory unit").selectOption("MiB");
    await page.getByLabel("Memory value", { exact: true }).fill("2048");
    await page.getByRole("button", { name: /Fixture GPU/ }).click();
    await page.getByRole("button", { name: /Socket 0/ }).click();
    await next.click();
    await page.getByLabel("environment key", { exact: true }).evaluate(element => {
      const data = new DataTransfer(); data.setData("text/plain", "REMOVE=1\nKEEP=two=parts");
      element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await expect(page.getByLabel("environment key", { exact: true })).toHaveCount(2);
    await page.getByRole("button", { name: "Remove row", exact: true }).first().click();
    await expect(page.getByLabel("environment key", { exact: true })).toHaveValue("KEEP");
    await expect(page.getByLabel("environment value", { exact: true })).toHaveValue("two=parts");
    await page.getByRole("button", { name: "Add row", exact: true }).nth(1).click();
    await page.getByLabel("labels key", { exact: true }).fill("team");
    await page.getByLabel("labels value", { exact: true }).fill("ml");
    await page.getByRole("button", { name: "Add row", exact: true }).nth(2).click();
    await page.getByLabel("selector key", { exact: true }).fill("zone");
    await page.getByLabel("selector value", { exact: true }).fill("lab");
    const addSecret = page.getByRole("button", { name: "Add secret", exact: true });
    await addSecret.click();
    await page.getByLabel("Secret", { exact: true }).selectOption("token");
    await page.getByLabel("Secret target", { exact: true }).fill("remove.json");
    await addSecret.click();
    await page.getByLabel("Secret", { exact: true }).nth(1).selectOption("token");
    await page.getByLabel("Secret mode", { exact: true }).nth(1).selectOption("env");
    await page.getByLabel("Secret target", { exact: true }).nth(1).fill("JOBDOCK_INVALID");
    await page.getByRole("button", { name: "Remove secret", exact: true }).first().click();
    await expect(page.getByLabel("Secret target", { exact: true })).toHaveValue("JOBDOCK_INVALID");
    const submit = page.getByRole("button", { name: "Create job", exact: true });
    await submit.click();
    await expect(page.getByLabel("Secret target", { exact: true })).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Secret target", { exact: true })).toBeFocused();
    expect(posts).toHaveLength(0);
    await page.getByLabel("Secret target", { exact: true }).fill("TOKEN");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByLabel("Memory unit")).toHaveValue("MiB");
    await expect(page.getByLabel("Memory value", { exact: true })).toHaveValue("2048");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByLabel("Command", { exact: true })).toHaveValue('python "hello world"');
    await expect(page.getByRole("button", { name: "Remove keep.txt", exact: true })).toBeVisible();
    await next.click(); await next.click();
    await submit.click();
    await expect.poll(() => posts.length).toBe(1);
    await expect(page.getByRole("button", { name: "Creating…", exact: true })).toBeDisabled();
    await expect(page.getByLabel("environment value", { exact: true })).toBeDisabled();
    await page.keyboard.press("Enter");
    expect(posts).toHaveLength(1);
    release!();
    await expect(page.getByText("Please retry the job", { exact: true })).toBeVisible();
    const environment = page.getByRole("region", { name: "Environment & placement", exact: true });
    await expect(environment).toHaveCSS("opacity", "1");
    await expect.poll(() => environment.evaluate(panel => Math.abs(panel.getBoundingClientRect().height - panel.parentElement!.getBoundingClientRect().height))).toBeLessThan(1);
    expect((await new AxeBuilder({ page }).include('section[aria-label="Environment & placement"]').analyze()).violations).toEqual([]);
    await page.screenshot({ path: info.outputPath("arrays-retry.png"), fullPage: true });
    fail = false;
    await submit.click();
    await expect.poll(() => posts.length).toBe(2);
    const spec = JSON.parse(posts[1].match(/name="spec"\r\n\r\n([^\r]+)\r\n/)![1]);
    expect(spec).toMatchObject({ name: "Array job", command: ["python", "hello world"], working_directory: "/work", environment: { KEEP: "two=parts" }, labels: { team: "ml" }, node_selector: { zone: "lab" }, target_node_id: node.id, resources: { memory_bytes: 2 * 1024 ** 3, cpu_package_id: "0", gpu: { count: 1, uuids: ["gpu-fixture"] } }, secret_refs: [{ name: "token", target: "TOKEN", mode: "env" }] });
    expect(spec).not.toHaveProperty("memoryUnit");
    expect(posts[1]).toContain('filename="keep.txt"');
    expect(posts[1]).toContain("keep payload");
    expect(posts[1]).not.toContain('filename="remove.txt"');
    release!();
    await expect(page).toHaveURL(/\/jobs\/job-1$/);
    expect(unexpected).toEqual([]); expect(errors).toEqual([]);
  });
}
