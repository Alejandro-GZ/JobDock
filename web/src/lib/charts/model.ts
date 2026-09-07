import { formatAxisValue } from "@/lib/chart-geometry";

export type ChartTheme = { mode: "inherit" | "light" | "dark"; background: string; foreground: string; muted: string; border: string };
export const jobDockChartTheme: ChartTheme = { mode: "inherit", background: "var(--card)", foreground: "var(--foreground)", muted: "var(--muted-foreground)", border: "var(--border)" };
export type ChartAxis = { title: string; unit: string; format: (value: number) => string };
export type ChartSeries<P> = { id: string; title: string; unit: string; color: string; points: P[] };
export type ChartModel<P> = {
  title: string; unit: string; series: ChartSeries<P>[]; colors: readonly string[];
  axes: { x: ChartAxis; y: ChartAxis };
  tooltip: { format: (point: P) => string };
  legend: { visible: boolean; items: Array<{ id: string; title: string; color: string }> };
  theme: ChartTheme;
};
export type ChartResult<M> = { status: "loading" } | { status: "empty"; message: string } | { status: "error"; message: string } | { status: "ready"; model: M };

export function chartResult<M extends { series: Array<{ points: unknown[] }> }>(query: { isLoading: boolean; isError: boolean }, model: M, emptyMessage: string): ChartResult<M> {
  if (query.isLoading) return { status: "loading" };
  if (query.isError) return { status: "error", message: "Chart data could not be loaded." };
  return model.series.some(series => series.points.length) ? { status: "ready", model } : { status: "empty", message: emptyMessage };
}
export function chartColors(colors: readonly string[]): readonly string[] { return colors.length ? colors : ["var(--primary)"]; }
export function chartAxis(title: string, unit = "", format = formatAxisValue): ChartAxis { return { title, unit, format }; }
