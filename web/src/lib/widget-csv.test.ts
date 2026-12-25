import { expect, it } from "vitest";
import { widgetCsv } from "./widget-csv";
import type { DashboardWidget } from "./dashboard-widgets";

const widget: DashboardWidget = { id: "a", type: "lineplot", size: { columns: 6, rows: 3 }, position: { x: 0, y: 0 }, sources: [{ kind: "metric", name: "loss, train" }], time_range: "1h" };
it("exports only the visible range, quoted", () => {
  const csv = widgetCsv(widget, [{ kind: "metric", name: "loss, train", unit: "ratio", points: [{ timestamp: 0, value: 9 }, { timestamp: 7200e3, value: .5, step: 2 }] }]);
  expect(csv).toBe('series,timestamp,step,value,unit\r\n"loss, train",1970-01-01T02:00:00.000Z,2,0.5,ratio\r\n');
});
it("neutralizes spreadsheet formulas and skips widgets without numeric data", () => {
  expect(widgetCsv({ ...widget, sources: [{ kind: "metric", name: "=cmd()" }] }, [{ kind: "metric", name: "=cmd()", unit: "", points: [{ timestamp: 0, value: -1 }] }])).toContain("'=cmd(),1970-01-01T00:00:00.000Z,,-1,");
  expect(widgetCsv({ ...widget, sources: [{ kind: "table", name: "rows" }] }, [])).toBeUndefined();
});
