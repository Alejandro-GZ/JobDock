import type { DashboardWidget, DashboardWidgetType } from "./dashboard-widgets";
import { chartRangePoints, type SeriesPoint } from "./series";

/**
 * The shared filter context of one dashboard view. The rules, in order:
 * 1. Values of one filter are alternatives (OR); different filters narrow each other (AND).
 * 2. Each column, the series, the steps and the time have at most one filter; the last interaction replaces it.
 * 3. The chart a filter comes from highlights the selection and is not narrowed by it.
 * 4. The time range preset applies first, then step and time filters.
 * 5. A widget without the filtered column, series or steps keeps showing all its data.
 */
export type DashboardFilterScope = "column" | "series" | "step" | "time";
export type DashboardFilter = {
  scope: DashboardFilterScope;
  /** Column name; empty for the other scopes. */
  field: string;
  /** Widget the selection was made in. */
  origin: string;
  values?: string[];
  min?: number;
  max?: number;
};
export type FilterTarget = Pick<DashboardFilter, "scope" | "field">;
type Row = { values: Record<string, unknown> };

/** The API accepts at most 200 conditions in one request. */
const maxConditions = 200;

export const filterID = (filter: FilterTarget) => filter.scope === "column" ? `column:${filter.field}` : filter.scope;
const isEmpty = (filter: DashboardFilter) => !filter.values?.length && filter.min == null && filter.max == null;
const conditions = (filters: DashboardFilter[]) => filters.reduce((sum, item) => sum + (item.values?.length ?? 1), 0);

export function setFilter(filters: DashboardFilter[], next: DashboardFilter): DashboardFilter[] {
  const id = filterID(next), index = filters.findIndex(item => filterID(item) === id);
  if (isEmpty(next)) return index < 0 ? filters : filters.filter((_, position) => position !== index);
  const result = index < 0 ? [...filters, next] : filters.map((item, position) => position === index ? next : item);
  return conditions(result) > maxConditions ? filters : result;
}
export const removeFilter = (filters: DashboardFilter[], target: FilterTarget) => filters.filter(item => filterID(item) !== filterID(target));

/** A plain choice replaces the selection, or clears it when it was the only one; an additive choice toggles it. */
export function toggleFilterValue(filters: DashboardFilter[], target: FilterTarget & { origin: string }, value: string, additive = false) {
  const current = filters.find(item => filterID(item) === filterID(target))?.values ?? [], selected = current.includes(value);
  const values = additive ? selected ? current.filter(item => item !== value) : [...current, value] : selected && current.length === 1 ? [] : [value];
  return setFilter(filters, { ...target, values });
}

/** Query parameters for a table, leaving out what the widget itself selected and columns the table lacks. */
export function tableFilterQuery(filters: DashboardFilter[], columns: readonly string[] | undefined, widgetID?: string, withoutField?: string) {
  const params = new URLSearchParams();
  for (const filter of filters) {
    if (filter.scope !== "column" || filter.origin === widgetID || filter.field === withoutField || columns && !columns.includes(filter.field)) continue;
    for (const value of filter.values ?? []) params.append("any", `${filter.field}=${value}`);
    if (filter.min != null || filter.max != null) params.append("range", `${filter.field}=${filter.min ?? ""},${filter.max ?? ""}`);
  }
  return params.toString();
}

/** The same rules as the server, for rows that are already in the browser. */
export function rowMatches(row: Row, filters: DashboardFilter[]) {
  return filters.every(filter => {
    if (filter.scope !== "column" || !(filter.field in row.values)) return true;
    const value = row.values[filter.field];
    if (value == null) return false;
    if (filter.values?.length) return filter.values.includes(String(value));
    return typeof value === "number" && (filter.min == null || value >= filter.min) && (filter.max == null || value <= filter.max);
  });
}
/** Reads what `tableFilterQuery` wrote. */
export function parseTableFilters(params: URLSearchParams): DashboardFilter[] {
  const filters = new Map<string, DashboardFilter>();
  const read = (raw: string) => { const at = raw.indexOf("="); return [raw.slice(0, at), raw.slice(at + 1)] as const; };
  for (const raw of params.getAll("any")) {
    const [field, value] = read(raw), known = filters.get(field);
    filters.set(field, { scope: "column", field, origin: "", values: [...known?.values ?? [], value] });
  }
  for (const raw of params.getAll("range")) {
    const [field, bounds] = read(raw), [min, max] = bounds.split(",").map(text => text === "" ? undefined : Number(text));
    filters.set(`range:${field}`, { scope: "column", field, origin: "", min, max });
  }
  return [...filters.values()];
}

/** Charts that can show fewer series without losing their meaning. */
const seriesTypes = new Set<DashboardWidgetType>(["lineplot", "loss_curve", "learning_curve", "anomaly_timeline", "barplot", "area_chart", "stacked_bar"]);
const windowTypes = new Set<DashboardWidgetType>([...seriesTypes, "scatterplot", "starplot"]);
const tableTypes = new Set<DashboardWidgetType>(["data_grid", "roc_curve", "precision_recall_curve", "calibration_curve", "prediction_vs_actual", "residual_plot", "feature_importance", "shap_summary", "partial_dependence", "embedding_scatter", "cluster_scatter", "bubble_chart", "parallel_coordinates", "pie_chart", "donut_chart", "treemap"]);
type NumericSource = { kind: string; name: string; points: SeriesPoint[] };
const seriesID = (source: { kind: string; name: string }) => `${source.kind}:${source.name}`;

/** The numeric sources of a widget after the shared filters, and the range still to apply. */
export function filterNumericSources<T extends NumericSource>(widget: DashboardWidget, sources: T[], filters: DashboardFilter[]): { sources: T[]; range: DashboardWidget["time_range"] } {
  const active = filters.filter(item => item.origin !== widget.id);
  const names = seriesTypes.has(widget.type) ? active.find(item => item.scope === "series")?.values : undefined;
  const chosen = names && sources.some(item => names.includes(seriesID(item))) ? sources.filter(item => names.includes(seriesID(item))) : sources;
  const windows = windowTypes.has(widget.type) ? active.filter(item => item.scope === "step" || item.scope === "time") : [];
  if (!windows.length) return { sources: chosen, range: widget.time_range };
  return {
    range: "all",
    sources: chosen.map(source => {
      // A constant anomaly threshold is reported once and holds for the whole chart.
      if (widget.type === "anomaly_timeline" && source.points.length === 1) return source;
      const stepped = source.points.some(point => point.step != null);
      return { ...source, points: chartRangePoints(source.points, widget.time_range ?? "all").filter(point => windows.every(filter => {
        if (filter.scope === "step" && !stepped) return true;
        const value = filter.scope === "step" ? point.step : point.timestamp;
        return value != null && (filter.min == null || value >= filter.min) && (filter.max == null || value <= filter.max);
      })) };
    }),
  };
}

/** Whether the filters set in other widgets change what this one shows. `columns` is undefined while its table loads. */
export function widgetIsFiltered(widget: DashboardWidget, sources: NumericSource[], columns: readonly string[] | undefined, filters: DashboardFilter[]) {
  const own = widget.sources.flatMap(reference => sources.filter(item => seriesID(item) === seriesID(reference)));
  return filters.some(filter => {
    if (filter.origin === widget.id) return true;
    if (filter.scope === "column") return tableTypes.has(widget.type) && (!columns || columns.includes(filter.field));
    if (filter.scope === "series") return seriesTypes.has(widget.type) && own.some(item => filter.values?.includes(seriesID(item)));
    return windowTypes.has(widget.type) && (filter.scope === "time" || own.some(item => item.points.some(point => point.step != null)));
  });
}

export function filterLabel(filter: FilterTarget) { return filter.scope === "column" ? filter.field : { series: "Series", step: "Step", time: "Time" }[filter.scope]; }
export function filterDescription(filter: DashboardFilter) {
  if (filter.values?.length) {
    const names = filter.values.map(value => filter.scope === "series" ? value.slice(value.indexOf(":") + 1) : value);
    return names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(", ");
  }
  const text = (value: number) => filter.scope === "time" ? new Date(value).toLocaleString() : new Intl.NumberFormat(undefined, { maximumSignificantDigits: 6 }).format(value);
  return filter.min == null ? `up to ${text(filter.max!)}` : filter.max == null ? `from ${text(filter.min)}` : `${text(filter.min)} – ${text(filter.max)}`;
}
