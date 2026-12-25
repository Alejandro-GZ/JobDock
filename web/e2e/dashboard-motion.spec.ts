import { expect, test } from "@playwright/test";
import { settled } from "./settled";
import { installFixtures, now } from "./ui-fixtures";

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  test(`Dashboard layout operations (${reducedMotion})`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.emulateMedia({ reducedMotion });
    const unexpected = await installFixtures(page), errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    let saved = { id: "dashboard-1", name: "Motion dashboard", sort_order: 0, is_default: true, created_at: now, updated_at: now, schema_version: 1, widgets: ["first", "second"].map((id, index) => ({ id, type: "kpi", grid_columns: 12, size: { columns: 6, rows: 4 }, position: { x: index * 6, y: 0 }, sources: [] })) };
    await page.route("**/api/v1/jobs/job-1/dashboards/dashboard-1", async route => {
      if (route.request().method() === "PUT") saved = { ...saved, ...route.request().postDataJSON() };
      await route.fulfill({ json: saved });
    });
    await page.goto("/jobs/job-1");
    await page.getByRole("tab", { name: "Metrics", exact: true }).click();
    await page.getByRole("button", { name: "Edit dashboard", exact: true }).click();
    const tiles = page.locator("[data-widget-id]"), first = page.locator('[data-widget-id="first"]');
    await expect(tiles).toHaveCount(2);
    const enabled = reducedMotion === "reduce" ? "disabled" : "enabled";
    await expect(first).toHaveAttribute("data-layout-motion", enabled);
    if (reducedMotion === "reduce") await expect(first).toHaveCSS("transition-property", "none");
    const resize = async (dx: number, dy: number) => {
      const grip = first.getByRole("img", {name:"Drag to resize widget"});
      await settled(page);
      await grip.hover();
      const box = (await grip.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, {steps:12});
      await page.mouse.up();
    };
    const second = page.locator('[data-widget-id="second"]'), undo = page.getByRole("button", { name: "Undo", exact: true });
    const moveHandle = second.getByRole("button", { name: "Move KPI / Scorecard widget" });
    await resize(140, 0); // Growing pushes the neighbour down instead of being blocked.
    await expect(first).toHaveAttribute("data-size", /^([789]|1[0-2])x4$/);
    await expect(second).toHaveAttribute("data-position", "6,4");
    await undo.click();
    await expect(first).toHaveAttribute("data-size", "6x4");
    await expect(second).toHaveAttribute("data-position", "6,0");
    await moveHandle.focus();
    await page.keyboard.press("ArrowLeft"); // Moving onto a neighbour swaps with it.
    await expect(second).toHaveAttribute("data-position", "5,0");
    await page.keyboard.press("Control+z");
    await expect(second).toHaveAttribute("data-position", "6,0");
    await expect(first).toHaveAttribute("data-position", "0,0");
    await settled(page);
    await moveHandle.hover();
    const dragBounds = await moveHandle.boundingBox();
    const grid = await second.boundingBox();
    await page.mouse.move(dragBounds!.x + dragBounds!.width / 2, dragBounds!.y + dragBounds!.height / 2);
    await page.mouse.down();
    await page.mouse.move(dragBounds!.x + dragBounds!.width / 2, dragBounds!.y + dragBounds!.height / 2 + grid!.height + 4, { steps: 12 });
    await page.mouse.up();
    await expect(second).not.toHaveAttribute("data-position", "6,0");
    const movedPosition = await second.getAttribute("data-position");
    await expect.poll(() => saved.widgets.find(widget=>widget.id==="second")?.position.y).toBeGreaterThan(0);
    // Keyboard movement shares RGL's bounds/collision policy and commits geometry.
    await moveHandle.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(second).toHaveAttribute("data-position", movedPosition!.replace(/^6,/, "5,"));
    const persistedPosition = await second.getAttribute("data-position");
    await expect.poll(() => saved.widgets.find(widget=>widget.id==="second")?.position.x).toBe(5);
    await page.reload();
    await page.getByRole("tab", { name: "Metrics", exact: true }).click();
    await expect(second).toHaveAttribute("data-position", persistedPosition!);
    await expect(second.getByRole("button", {name: "Move KPI / Scorecard widget"})).toHaveCount(0);
    await page.getByRole("button", { name: "Edit dashboard", exact: true }).click();
    await expect(second).toHaveAttribute("data-position", persistedPosition!);
    const handle = first.getByRole("img", { name: "Drag to resize widget" });
    await settled(page);
    await handle.hover();
    const bounds = await handle.boundingBox();
    await page.mouse.move(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2);
    await page.mouse.down();
    await expect(first).toHaveAttribute("data-layout-motion", "disabled");
    await page.mouse.move(bounds!.x - 90, bounds!.y + 65, { steps: 4 });
    await expect(first).not.toHaveAttribute("data-size", "6x4");
    const size = await first.getAttribute("data-size");
    expect(saved.widgets.find(widget=>widget.id==="first")?.size).toEqual({columns:6,rows:4});
    await page.mouse.up();
    await expect(first).toHaveAttribute("data-layout-motion", enabled);
    await expect(first).toHaveAttribute("data-size", size!);
    await expect.poll(()=>{const value=saved.widgets.find(widget=>widget.id==="first")!.size;return `${value.columns}x${value.rows}`;}).toBe(size);
    await page.reload();
    await page.getByRole("tab", {name:"Metrics",exact:true}).click();
    await expect(first).toHaveAttribute("data-size",size!);
    await expect(first.getByRole("img",{name:"Drag to resize widget"})).not.toBeVisible();
    await page.getByRole("button",{name:"Edit dashboard",exact:true}).click();
    await second.getByRole("button", { name: "Remove widget", exact: true }).click();
    await expect(second).toHaveCount(0);
    await expect(tiles).toHaveCount(1);
    await resize(-1000,-1000);
    await expect(first).toHaveAttribute("data-size","1x1");
    await resize(1600,1600);
    await expect(first).toHaveAttribute("data-size","12x12");
    await expect.poll(()=>saved.widgets[0].size).toEqual({columns:12,rows:12});
    await resize(-300,-400);
    const palette = page.getByRole("complementary", { name: "Widget library" }).getByRole("button", { name: /^Bar plot/ });
    const canvas = (await page.locator("[data-dashboard-canvas]").boundingBox())!;
    await palette.hover();
    await page.mouse.down();
    await page.mouse.move(canvas.x + 200, canvas.y + 150, { steps: 6 });
    await expect(page.locator("[data-drag-chip]")).toHaveText("Bar plot");
    await expect(tiles).toHaveCount(2);
    // Leaving the canvas or pressing Escape gives up on the drop.
    await page.keyboard.press("Escape");
    await expect(tiles).toHaveCount(1);
    await page.mouse.up();
    // The keyboard reaches the canvas too, one step at a time.
    await palette.focus();
    await page.keyboard.press("Space");
    await expect(page.locator("[data-drag-chip]")).toBeVisible();
    // dnd-kit starts listening just after the chip appears, so the first arrow can come too early.
    await expect(async () => {
      await page.keyboard.press("ArrowRight");
      await expect(tiles).toHaveCount(2, { timeout: 500 });
    }).toPass({ timeout: 5000 });
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Space");
    await expect(page.locator("[data-drag-chip]")).toHaveCount(0);
    await expect(tiles).toHaveCount(2);
    await page.getByRole("tab", { name: "Format", exact: true }).click();
    const swatch = page.getByRole("button", { name: "Apply #2563eb" }), tile = (await first.boundingBox())!;
    await swatch.hover();
    await page.mouse.down();
    await page.mouse.move(tile.x + tile.width / 2, tile.y + 12, { steps: 6 });
    await expect(first.locator('[data-paint-preview="widget"]')).toBeVisible();
    await page.mouse.up();
    await expect.poll(() => (saved.widgets.find(widget => widget.id === "first") as { appearance?: { accent_color?: string } } | undefined)?.appearance?.accent_color).toBe("#2563eb");
    await expect(page.locator('[data-widget-type="barplot"]')).toHaveAttribute("data-layout-motion", enabled);
    await expect.poll(() => saved.widgets.length).toBe(2);
    await expect(first.getByRole("img", {name:"Drag to resize widget"})).toBeVisible();
    await tiles.evaluateAll(async elements => { await Promise.all(elements.flatMap(element=>element.getAnimations().map(animation=>animation.finished))); });
    await page.screenshot({ path: info.outputPath("editor.png"), fullPage: true });
    expect(unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}


test("Dashboard generates responsive views without saving compact geometry", async ({page}, info)=>{
  const unexpected=await installFixtures(page), errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  const widgets=Array.from({length:4},(_,i)=>({id:`responsive-${i}`,type:"kpi",grid_columns:12,size:{columns:6,rows:4},position:{x:(i%2)*6,y:Math.floor(i/2)*6},sources:[]}));
  let writes=0;
  await page.route("**/api/v1/jobs/job-1/dashboards/dashboard-1",async route=>{
    if(route.request().method()==="PUT") writes++;
    await route.fulfill({json:{id:"dashboard-1",name:"Responsive dashboard",schema_version:1,widgets,created_at:now,updated_at:now}});
  });
  await page.setViewportSize({width:1600,height:1000});
  await page.goto("/jobs/job-1");
  await page.getByRole("tab",{name:"Metrics",exact:true}).click();
  const grid=page.locator("[data-dashboard-grid]"),tiles=page.locator("[data-widget-id]");
  await expect(tiles).toHaveCount(4);
  const canonical=await tiles.evaluateAll(elements=>elements.map(element=>({position:element.getAttribute("data-position"),size:element.getAttribute("data-size")})));
  for(const [width,breakpoint] of [[1600,"large"],[1100,"desktop"],[768,"tablet"],[390,"mobile"],[1600,"large"]] as const){
    await page.setViewportSize({width,height:1000});
    await expect(grid).toHaveAttribute("data-breakpoint",breakpoint);
    await expect(tiles).toHaveCount(4);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const host=(await grid.boundingBox())!;
    const bounds=await tiles.evaluateAll(elements=>elements.map(element=>{const rect=element.getBoundingClientRect();return {x:rect.x,y:rect.y,right:rect.right,bottom:rect.bottom,height:rect.height};}));
    for(const [i,box] of bounds.entries()){
      expect(box.x).toBeGreaterThanOrEqual(host.x-1);
      expect(box.right).toBeLessThanOrEqual(host.x+host.width+1);
      if(breakpoint==="mobile"||breakpoint==="tablet") expect(box.height).toBeGreaterThanOrEqual(220);
      for(const other of bounds.slice(i+1)) expect(box.right<=other.x+1||other.right<=box.x+1||box.bottom<=other.y+1||other.bottom<=box.y+1).toBe(true);
    }
    expect(await tiles.evaluateAll(elements=>elements.map(element=>({position:element.getAttribute("data-position"),size:element.getAttribute("data-size")})))).toEqual(canonical);
    if(breakpoint==="mobile"){
      await tiles.last().scrollIntoViewIfNeeded();
      await expect(tiles.last()).toBeInViewport();
      await page.getByRole("button",{name:"Edit dashboard",exact:true}).click();
      await expect(page.getByRole("status").filter({hasText:"Layout editing is available"})).toBeVisible();
      await expect(page.getByRole("complementary",{name:"Widget library"})).toHaveCount(0);
      await expect(tiles.locator(".dashboard-drag-handle")).toHaveCount(0);
      await page.screenshot({path:info.outputPath("responsive-mobile.png"),fullPage:true});
      await page.getByRole("button",{name:"Done",exact:true}).click();
    }
  }
  expect(writes).toBe(0);
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
});
