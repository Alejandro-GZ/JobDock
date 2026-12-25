// @vitest-environment jsdom
import { stubResizeObserver } from "@/test/resize-observer";
import { beforeEach as setupMotion } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ObservabilityDashboard } from "./observability-dashboard";
import { TooltipProvider } from "@/components/ui/tooltip";
const wrap = (node: React.ReactNode) => <TooltipProvider>{node}</TooltipProvider>;
beforeAll(() => Object.defineProperties(HTMLElement.prototype, {
    hasPointerCapture: { configurable: true, value: () => false },
    setPointerCapture: { configurable: true, value: () => undefined },
    scrollIntoView: { configurable: true, value: () => undefined },
}));
setupMotion(() => vi.stubGlobal("matchMedia", () => ({matches:true,addEventListener(){},removeEventListener(){}})));
stubResizeObserver();
describe("ObservabilityDashboard", () => {
    afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
    it("adds widgets by dropping them from the library or choosing them", async () => {
        const changed = vi.fn(), user = userEvent.setup();
        render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready editMode numericSources={[]} matrices={[]} markers={[]} initialWidgets={[]} onWidgetsChange={changed}/>));
        expect(await screen.findByText("Choose a widget from the library, or drag one here.")).toBeTruthy();
        for (const heading of ["Trends", "Relationships", "Summaries", "Diagnostics", "Operational"])
            expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
        const palette = screen.getByRole("button", { name: /^Bar plot/ }), canvas = "[data-dashboard-canvas]";
        const outside = await dragOver(palette, canvas);
        expect(document.querySelector('[data-widget-type="barplot"]')).toBeTruthy();
        fireEvent.keyDown(document, { code: "Escape" });
        await waitFor(() => expect(document.querySelector('[data-widget-type="barplot"]')).toBeNull());
        outside.drop();
        expect(changed).not.toHaveBeenCalled();
        const drag = await dragOver(palette, canvas);
        expect(document.querySelector('[data-widget-type="barplot"]')).toBeTruthy();
        expect(changed).not.toHaveBeenCalled();
        drag.drop();
        await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
        await user.type(screen.getByRole("searchbox", { name: "Search widgets" }), "gau");
        expect(screen.queryByText("Bar plot", { selector: "button *" })).toBeNull();
        await user.click(screen.getByRole("button", { name: /Gauge \/ Bullet/ }));
        await waitFor(() => expect(document.querySelector('[data-widget-type="gauge"]')).toBeTruthy());
        expect(changed.mock.calls.at(-1)?.[0]).toHaveLength(2);
        expect(document.querySelectorAll('[data-resize-handle="se"]')).toHaveLength(2);
    });
    it("stops adding widgets at the limit the server accepts", async () => {
        const changed = vi.fn(), saved = Array.from({ length: 64 }, (_, index) => ({ id: `w${index}`, type: "kpi" as const, size: { columns: 1, rows: 1 }, position: { x: index % 12, y: Math.floor(index / 12) }, sources: [], grid_columns: 12 as const }));
        render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready editMode numericSources={[]} matrices={[]} markers={[]} initialWidgets={saved} onWidgetsChange={changed}/>));
        await waitFor(() => expect(document.querySelectorAll("[data-widget-id]")).toHaveLength(64));
        fireEvent.click(screen.getByRole("button", { name: /^Bar plot/ }));
        expect(document.querySelectorAll("[data-widget-id]")).toHaveLength(64);
        expect(changed).not.toHaveBeenCalled();
    });
    it("undoes, redoes, duplicates and removes from the keyboard", async () => {
        const saved = [{ id: "first", type: "kpi" as const, size: { columns: 4, rows: 2 }, position: { x: 0, y: 0 }, sources: [], grid_columns: 12 as const }], tiles = () => document.querySelectorAll("[data-widget-id]");
        render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready editMode numericSources={[]} matrices={[]} markers={[]} initialWidgets={saved}/>));
        await waitFor(() => expect(tiles()).toHaveLength(1));
        const undo = screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement;
        expect(undo.disabled).toBe(true);
        fireEvent.click(tiles()[0].querySelector("[data-widget-surface]")!);
        fireEvent.keyDown(document.body, { key: "d", ctrlKey: true });
        await waitFor(() => expect(tiles()).toHaveLength(2));
        expect(document.querySelector('[data-position="4,0"]')).toBeTruthy();
        fireEvent.keyDown(document.body, { key: "Delete" });
        await waitFor(() => expect(tiles()).toHaveLength(1));
        fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
        await waitFor(() => expect(tiles()).toHaveLength(2));
        fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
        await waitFor(() => expect(tiles()).toHaveLength(1));
        expect(undo.disabled).toBe(true);
        fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
        await waitFor(() => expect(tiles()).toHaveLength(2));
        fireEvent.keyDown(screen.getByRole("searchbox", { name: "Search widgets" }), { key: "Delete" });
        expect(tiles()).toHaveLength(2);
    });
    it("switches the visual, keeps its data and undoes it", async () => {
        const user = userEvent.setup(), changed = vi.fn(), source = { kind: "metric" as const, name: "loss", title: "loss", unit: "ratio", points: [{ timestamp: 1000, value: .5 }] }, saved = [{ id: "loss", type: "lineplot" as const, title: "Loss", size: { columns: 6, rows: 3 }, position: { x: 0, y: 0 }, sources: [{ kind: "metric" as const, name: "loss" }], grid_columns: 12 as const, appearance: { schema_version: 1 as const, line_width: 4 } }];
        render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready editMode numericSources={[source]} matrices={[]} markers={[]} initialWidgets={saved} onWidgetsChange={changed}/>));
        await user.click(await screen.findByRole("button", { name: "Configure widget data" }));
        await user.click(screen.getByRole("radio", { name: "Area chart" }));
        await waitFor(() => expect(changed.mock.calls.at(-1)?.[0][0]).toMatchObject({ id: "loss", type: "area_chart", title: "Loss", size: { columns: 6, rows: 3 }, sources: [{ kind: "metric", name: "loss" }] }));
        expect(changed.mock.calls.at(-1)?.[0][0].appearance.line_width).toBeUndefined();
        await user.click(screen.getByRole("button", { name: "Undo" }));
        await waitFor(() => expect(changed.mock.calls.at(-1)?.[0][0]).toMatchObject({ type: "lineplot", appearance: { line_width: 4 } }));
    });
    it("overrides the time range while viewing without saving it", async () => {
        const user = userEvent.setup(), changed = vi.fn(), source = { kind: "metric" as const, name: "loss", title: "loss", unit: "ratio", points: [{ timestamp: 0, value: .9 }, { timestamp: 7200e3, value: .5 }] }, saved = [{ id: "loss", type: "lineplot" as const, title: "Loss", size: { columns: 6, rows: 3 }, position: { x: 0, y: 0 }, sources: [{ kind: "metric" as const, name: "loss" }], grid_columns: 12 as const }];
        render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready numericSources={[source]} matrices={[]} markers={[]} initialWidgets={saved} onWidgetsChange={changed}/>));
        expect(await screen.findByRole("img", { name: /with 2 points/ })).toBeTruthy();
        await user.click(screen.getByRole("button", { name: "Last 1h" }));
        expect(await screen.findByRole("img", { name: /with 1 points/ })).toBeTruthy();
        await user.click(screen.getByRole("button", { name: "Expand Loss" }));
        expect(screen.getByRole("dialog", { name: "Loss" }).querySelector("svg[role=img]")).toBeTruthy();
        expect(changed).not.toHaveBeenCalled();
    });
    it("renders real values in both view and edit mode", async () => {
        const source = { kind: "metric" as const, name: "loss", title: "loss", unit: "ratio", points: [{ timestamp: 1000, value: .5 }] }, saved = [{ id: "loss", type: "lineplot" as const, size: { columns: 2, rows: 1 }, position: { x: 0, y: 0 }, sources: [{ kind: "metric" as const, name: "loss" }], grid_columns: 4 as const }];
        const { rerender } = render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready numericSources={[source]} matrices={[]} markers={[]} initialWidgets={saved}/>));
        expect(await screen.findByRole("img", { name: /Line plot lineplot/ })).toBeTruthy();
        rerender(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready editMode numericSources={[source]} matrices={[]} markers={[]} initialWidgets={saved}/>));
        expect(document.querySelector('[inert] svg[aria-label^="Line plot lineplot"]')).toBeTruthy();
        expect(screen.getByRole("button", { name: "Move Line plot widget" })).toBeTruthy();
    });
    it("preconfigures declared phase sources and activates them when data arrives", async () => {
        const waiting = { kind: "metric" as const, name: "validation_loss", title: "validation_loss", unit: "ratio", points: [], phase: "validation", declared: true, observed: false }, saved = [{ id: "future-loss", type: "lineplot" as const, size: { columns: 6, rows: 3 }, position: { x: 0, y: 0 }, sources: [{ kind: "metric" as const, name: "validation_loss" }], grid_columns: 12 as const }];
        const { rerender } = render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready numericSources={[waiting]} matrices={[]} markers={[]} initialWidgets={saved}/>));
        expect(await screen.findByText("Waiting for data")).toBeTruthy();
        expect(screen.getByText("Phase: validation")).toBeTruthy();
        rerender(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready numericSources={[{ ...waiting, observed: true, points: [{ timestamp: 1000, value: .4 }] }]} matrices={[]} markers={[]} initialWidgets={saved}/>));
        expect(await screen.findByRole("img", { name: /Line plot lineplot with 1 points/ })).toBeTruthy();
        expect(screen.queryByText("Waiting for data")).toBeNull();
    });
    it("offers declared matrix sources before observations exist", async () => {
        const user = userEvent.setup(), descriptors = [{ name: "validation_confusion", type: "matrix", phase: "validation", declared: true, observed: false }], saved = [{ id: "matrix", type: "confusion_matrix" as const, size: { columns: 6, rows: 3 }, position: { x: 0, y: 0 }, sources: [{ kind: "matrix" as const, name: "validation_confusion" }], grid_columns: 12 as const }];
        const { rerender } = render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready editMode numericSources={[]} observableSources={descriptors} matrices={[]} markers={[]} initialWidgets={saved}/>));
        await user.click(screen.getByRole("button", { name: "Configure widget data" }));
        expect(screen.getByRole("combobox", { name: "Source" }).textContent).toContain("validation · validation_confusion");
        rerender(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready numericSources={[]} observableSources={descriptors} matrices={[]} markers={[]} initialWidgets={saved}/>));
        expect(await screen.findByText("Waiting for data")).toBeTruthy();
    });
    it("does not query declared table sources until an observation exists", async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal("fetch", fetchMock);
        const descriptors = [{ name: "category_snapshot", type: "table", phase: "evaluation", declared: true, observed: false, tags: ["table:categorical"] }], saved = [{ id: "pie", type: "pie_chart" as const, size: { columns: 6, rows: 4 }, position: { x: 0, y: 0 }, sources: [{ kind: "table" as const, name: "category_snapshot" }], grid_columns: 12 as const }];
        render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready numericSources={[]} observableSources={descriptors} matrices={[]} markers={[]} initialWidgets={saved}/>));
        expect(await screen.findByText("Waiting for data")).toBeTruthy();
        expect(screen.getByText("Phase: evaluation")).toBeTruthy();
        expect(fetchMock).not.toHaveBeenCalled();
    });
    it("materializes a template replacement as an ordinary editable dashboard", async () => {
        const source = { kind: "metric" as const, name: "loss", title: "loss", unit: "ratio", points: [] }, saved = [{ id: "logs", type: "logs" as const, size: { columns: 4, rows: 2 }, position: { x: 0, y: 0 }, sources: [{ kind: "log" as const, name: "stdout" }], grid_columns: 4 as const }], replacement = [{ id: "loss", type: "lineplot" as const, size: { columns: 2, rows: 1 }, position: { x: 0, y: 0 }, sources: [{ kind: "metric" as const, name: "loss" }], grid_columns: 4 as const }], changed = vi.fn();
        vi.stubGlobal("EventSource", class { addEventListener() {} close() {} });
        const { rerender } = render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready editMode numericSources={[source]} matrices={[]} markers={[]} initialWidgets={saved} onWidgetsChange={changed}/>));
        await waitFor(() => expect(document.querySelector('[data-widget-type="logs"]')).toBeTruthy());
        rerender(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready editMode numericSources={[source]} matrices={[]} markers={[]} initialWidgets={saved} replacement={{ key: "template-1", widgets: replacement }} onWidgetsChange={changed}/>));
        await waitFor(() => expect(document.querySelector('[data-widget-type="lineplot"]')).toBeTruthy());
        expect(screen.getByRole("button", { name: "Configure widget data" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Remove widget" })).toBeTruthy();
        expect(changed).not.toHaveBeenCalled();
    });
    it("moves and resizes a tile from the keyboard, swapping its neighbour", async () => {
        const saved = ["first", "second"].map((id, index) => ({ id, type: "kpi" as const, size: { columns: 1, rows: 1 }, position: { x: index, y: 0 }, sources: [], grid_columns: 12 as const })), at = (id: string) => { const tile = document.querySelector<HTMLElement>(`[data-widget-id="${id}"]`)!; return `${tile.dataset.position} ${tile.dataset.size}`; };
        render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready editMode numericSources={[]} matrices={[]} markers={[]} initialWidgets={saved}/>));
        await waitFor(() => expect(document.querySelectorAll("[data-widget-id]")).toHaveLength(2));
        const handle = () => document.querySelector('[data-widget-id="second"]')!.querySelector("button")!;
        fireEvent.keyDown(handle(), { key: "ArrowLeft" });
        expect([at("first"), at("second")]).toEqual(["1,0 1x1", "0,0 1x1"]);
        fireEvent.keyDown(handle(), { key: "ArrowRight", shiftKey: true });
        expect([at("first"), at("second")]).toEqual(["1,1 1x1", "0,0 2x1"]);
    });
    it("previews paint targets and creates three-stop gradients from quick colors",async()=>{
        const changed=vi.fn(),source={kind:"metric" as const,name:"temperature",title:"Temperature",unit:"°C",points:[{timestamp:1,value:40}]},saved=[{id:"gauge",type:"gauge" as const,size:{columns:4,rows:3},position:{x:0,y:0},sources:[{kind:"metric" as const,name:"temperature"}],grid_columns:4 as const}];
        render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready editMode numericSources={[source]} matrices={[]} markers={[]} initialWidgets={saved} onWidgetsChange={changed}/>));fireEvent.mouseDown(await screen.findByRole("tab",{name:"Format"}));const color=screen.getByRole("button",{name:"Apply #2563eb"}),clear=screen.getByRole("button",{name:"Remove explicit color"}),tile=document.querySelector<HTMLElement>('[data-widget-id="gauge"]')!,surface="[data-widget-surface]",series="[data-series-target]";
        let drag=await dragOver(color,surface);
        expect(tile.querySelector('[data-paint-preview="widget"]')).toBeTruthy();
        drag.drop();
        await waitFor(()=>expect(changed.mock.calls.at(-1)?.[0]?.[0].appearance.gradient).toHaveLength(3));
        expect(changed.mock.calls.at(-1)?.[0]?.[0].appearance.accent_color).toBe("#2563eb");
        drag=await dragOver(color,series);
        expect(tile.querySelector<HTMLElement>(series)!.dataset.paintPreview).toBe("series");
        drag.drop();
        await waitFor(()=>expect(changed.mock.calls.at(-1)?.[0]?.[0].appearance.series["metric:temperature"].color).toBe("#2563eb"));
        (await dragOver(clear,series)).drop();
        await waitFor(()=>expect(changed.mock.calls.at(-1)?.[0]?.[0].appearance.series["metric:temperature"]).toBeUndefined());
        (await dragOver(clear,surface)).drop();
        await waitFor(()=>expect(changed.mock.calls.at(-1)?.[0]?.[0].appearance.gradient).toBeUndefined());
        expect(changed.mock.calls.at(-1)?.[0]?.[0].appearance.accent_color).toBeUndefined();
    });
    it("keeps a custom color until it is explicitly applied or dragged",async()=>{
        const changed=vi.fn(),source={kind:"metric" as const,name:"temperature",title:"Temperature",unit:"°C",points:[{timestamp:1,value:40}]},saved=[{id:"gauge",type:"gauge" as const,size:{columns:4,rows:3},position:{x:0,y:0},sources:[{kind:"metric" as const,name:"temperature"}],grid_columns:4 as const}];
        render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready editMode numericSources={[source]} matrices={[]} markers={[]} initialWidgets={saved} onWidgetsChange={changed}/>));fireEvent.mouseDown(await screen.findByRole("tab",{name:"Format"}));const tile=document.querySelector<HTMLElement>('[data-widget-id="gauge"]')!;fireEvent.click(tile.querySelector("[data-widget-surface]")!);fireEvent.change(screen.getByLabelText("Custom color hex"),{target:{value:"#123456"}});expect(changed).not.toHaveBeenCalled();await userEvent.click(screen.getByRole("button",{name:"Apply custom color"}));await waitFor(()=>expect(changed.mock.calls.at(-1)?.[0]?.[0].appearance.accent_color).toBe("#123456"));expect(changed.mock.calls.at(-1)?.[0]?.[0].appearance.gradient).toHaveLength(3);(await dragOver(screen.getByRole("button",{name:"Remove explicit color"}),"[data-widget-surface]")).drop();await waitFor(()=>expect(changed.mock.calls.at(-1)?.[0]?.[0].appearance.accent_color).toBeUndefined());fireEvent.change(screen.getByLabelText("Custom color hex"),{target:{value:"#123456"}});(await dragOver(screen.getByRole("button",{name:"Drag custom color #123456"}),"[data-widget-surface]")).drop();await waitFor(()=>expect(changed.mock.calls.at(-1)?.[0]?.[0].appearance.accent_color).toBe("#123456"));
    });
    it("configures widget data and time range from its editing shell", async () => {
        const user = userEvent.setup(), changed = vi.fn(), sources = [{ kind: "metric" as const, name: "loss", title: "loss", unit: "ratio", points: [{ timestamp: 1, value: .8, step: 1 }] }, { kind: "metric" as const, name: "duration", title: "duration", unit: "seconds", points: [{ timestamp: 1, value: 8, step: 1 }] }], saved = [{ id: "loss", type: "lineplot" as const, size: { columns: 2, rows: 1 }, position: { x: 0, y: 0 }, sources: [{ kind: "metric" as const, name: "loss" }], grid_columns: 4 as const }];
        render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready editMode numericSources={sources} matrices={[]} markers={[]} initialWidgets={saved} onWidgetsChange={changed}/>));
        await user.click(screen.getByRole("button", { name: "Configure widget data" }));
        expect(screen.getByRole("combobox", { name: "Time range" })).toBeTruthy();
        expect(screen.queryByRole("combobox", { name: "Color scheme" })).toBeNull();
        screen.getByRole("combobox", { name: "Series to add" }).focus();
        await user.keyboard("{Enter}{ArrowDown}{Enter}");
        await user.click(screen.getByRole("button", { name: "Add selected series" }));
        await waitFor(() => expect(changed.mock.calls.at(-1)?.[0]?.[0].sources).toEqual([{ kind: "metric", name: "loss" }, { kind: "metric", name: "duration" }]));
        await user.click(screen.getByRole("button", { name: "Configure widget appearance" }));
        expect(screen.getByRole("combobox", { name: "Color scheme" })).toBeTruthy();
        expect(screen.getByRole("combobox", { name: "Legend" })).toBeTruthy();
        expect(screen.getByRole("combobox", { name: "Line style" })).toBeTruthy();
        await user.type(screen.getByLabelText("Widget title"), "Training signals");
        await user.type(screen.getByLabelText("Widget subtitle"), "Validation split");
        await user.click(screen.getByRole("checkbox", { name: "Show points" }));
        await user.clear(screen.getByLabelText("Y axis label"));
        await user.type(screen.getByLabelText("Y axis label"), "Objective");
        await user.clear(screen.getByLabelText("loss display label"));
        await user.type(screen.getByLabelText("loss display label"), "Loss");
        await waitFor(() => expect(changed.mock.calls.at(-1)?.[0]?.[0]).toMatchObject({ title: "Training signals", appearance: { schema_version: 1, subtitle: "Validation split", show_points: true, y_axis: { label: "Objective" }, series: { "metric:loss": { label: "Loss" } } } }));
    }, 20_000);
    it("configures a widget from a dialog where the inspector does not fit", async () => {
        vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
        const user = userEvent.setup(), changed = vi.fn(), sources = [{ kind: "metric" as const, name: "loss", title: "loss", unit: "ratio", points: [{ timestamp: 1, value: .8, step: 1 }] }], saved = [{ id: "loss", type: "lineplot" as const, title: "Loss", size: { columns: 6, rows: 3 }, position: { x: 0, y: 0 }, sources: [{ kind: "metric" as const, name: "loss" }], grid_columns: 12 as const }];
        render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready editMode numericSources={sources} matrices={[]} markers={[]} initialWidgets={saved} onWidgetsChange={changed}/>));
        expect(screen.queryByRole("complementary", { name: "Widget inspector" })).toBeNull();
        await user.click(screen.getByRole("button", { name: "Configure widget appearance" }));
        expect(screen.getByRole("dialog", { name: "Settings · Loss" })).toBeTruthy();
        await user.type(screen.getByLabelText("Widget subtitle"), "Val");
        await waitFor(() => expect(changed.mock.calls.at(-1)?.[0]?.[0]).toMatchObject({ position: { x: 0, y: 0 }, appearance: { subtitle: "Val" } }));
    });
    it("renders a legacy gauge and exposes its migrated domain in edit mode", async () => {
        const user = userEvent.setup(), source = { kind: "metric" as const, name: "temperature", title: "Temperature", unit: "°C", points: [{ timestamp: 1, value: 20 }, { timestamp: 2, value: 40 }] }, saved = [{ id: "gauge", type: "gauge" as const, size: { columns: 6, rows: 3 }, position: { x: 0, y: 0 }, sources: [{ kind: "metric" as const, name: "temperature" }], grid_columns: 12 as const, gauge_max_mode: "fixed" as const, gauge_max_value: 100 }];
        const { rerender } = render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready numericSources={[source]} matrices={[]} markers={[]} initialWidgets={saved}/>));
        expect(await screen.findByRole("meter", { name: "Temperature: 40 °C" })).toBeTruthy();
        rerender(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready editMode numericSources={[source]} matrices={[]} markers={[]} initialWidgets={saved}/>));
        await user.click(screen.getByRole("button", { name: "Configure widget data" }));
        expect(screen.getByRole("combobox", { name: "Gauge presentation" }).textContent).toContain("Gauge");
        expect((screen.getByLabelText("Maximum") as HTMLInputElement).value).toBe("100");
    });
    it("shows a single combined Logs console with stream selection beside its title", async () => {
        class EventSourceStub {
            onopen = null;
            onerror = null;
            addEventListener() { }
            close() { }
        }
        vi.stubGlobal("EventSource", EventSourceStub);
        const user = userEvent.setup(), saved = [{ id: "logs", type: "logs" as const, size: { columns: 4, rows: 2 }, position: { x: 0, y: 0 }, sources: [{ kind: "log" as const, name: "stdout" }], grid_columns: 4 as const }];
        render(wrap(<ObservabilityDashboard jobID="job" attemptID="attempt" ready numericSources={[]} matrices={[]} markers={[]} initialWidgets={saved}/>));
        expect((await screen.findAllByText("Logs")).length).toBeGreaterThan(0);
        expect(screen.queryByText("stdout")).toBeNull();
        await user.click(screen.getByRole("button", { name: "Configure widget data" }));
        expect((screen.getByRole("checkbox", { name: "stdout" }) as HTMLInputElement).checked).toBe(true);
        await user.click(screen.getByRole("checkbox", { name: "stderr" }));
        await user.click(screen.getByRole("button", { name: "Apply" }));
    });
});

/** Picks up `source` with the mouse and holds it over `target`, the only thing on screen with a size. */
async function dragOver(source: Element, target: string) {
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        const [start, size] = this.matches(target) ? [10, 100] : [-1, 0];
        return { x: start, y: start, left: start, top: start, width: size, height: size, right: start + size, bottom: start + size, toJSON: () => undefined };
    });
    fireEvent.mouseDown(source, { button: 0, clientX: 900, clientY: 900 });
    fireEvent.mouseMove(document, { clientX: 910, clientY: 910 });
    let step = 0;
    await waitFor(() => { fireEvent.mouseMove(document, { clientX: 50 + step++ % 9, clientY: 50 }); expect(document.querySelector('[data-paint-preview], [data-widget-type="barplot"]')).toBeTruthy(); });
    return { drop: () => { fireEvent.mouseUp(document); rect.mockRestore(); } };
}
