import { chartRangePoints } from "@/components/time-series-chart";
import type { SeriesPoint } from "./series";
import type { DashboardWidget } from "./dashboard-widgets";

type CsvSeries = { kind: string; name: string; unit: string; points: SeriesPoint[] };

/** The numeric rows a widget is currently showing, or undefined when it has none. */
export function widgetCsv(widget: DashboardWidget, sources: readonly CsvSeries[]): string | undefined {
  const rows = widget.sources.flatMap(reference => {
    const source = sources.find(item => item.kind === reference.kind && item.name === reference.name);
    return source ? chartRangePoints(source.points, widget.time_range ?? "all").map(point => [source.name, new Date(point.timestamp).toISOString(), point.step ?? "", point.value, source.unit]) : [];
  });
  return rows.length ? [["series", "timestamp", "step", "value", "unit"], ...rows].map(row => row.map(cell).join(",")).join("\r\n") + "\r\n" : undefined;
}
function cell(value: string | number) {
  if (typeof value === "number") return String(value);
  // A leading formula character would run as a formula when opened in a spreadsheet.
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
export function downloadCsv(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" })), anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${filename.trim().replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^-+|-+$/g, "") || "widget"}.csv`;
  document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
