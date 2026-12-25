import { TableSkeleton } from "@/components/skeletons";
import { useEffect, useId, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FilterX } from "lucide-react";
import { api } from "@/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { NumericWidgetSource } from "@/components/widget-data-editor";
import { columnTarget, filterID, tableFilterQuery, type DashboardFilter, type FilterTarget } from "@/lib/dashboard-filters";
import type { DashboardWidget } from "@/lib/dashboard-widgets";
import { loadedTableColumns, sameTable, useDashboardFilters, withFilters } from "@/lib/use-dashboard-filters";
import type { TableColumn } from "@/types";

const listed = 100;
type Props = { jobID: string; attemptID: string; widget: DashboardWidget; numericSources: NumericWidgetSource[] };

/** Sets the dashboard's shared filters from a list of values or a range. */
export function SlicerWidget(props: Props) {
  if (props.widget.sources[0]?.kind === "table") return <TableSlicer {...props}/>;
  return <SeriesSlicer {...props}/>;
}

export function useTableColumns(jobID: string, attemptID: string, name?: string) {
  return useQuery({ queryKey: ["job-table", jobID, attemptID, name, "columns"], queryFn: () => api.table(jobID, attemptID, name!, "limit=1"), enabled: !!name, staleTime: 60_000 }).data?.columns;
}
/** Text columns make the most useful list; identifiers usually come first in numeric tables. */
export const slicerColumn = (widget: DashboardWidget, columns?: TableColumn[]) => columns?.find(column => column.name === widget.table_columns?.[0]) ?? columns?.find(column => column.type === "string" || column.type === "boolean") ?? columns?.[0];

function TableSlicer({ jobID, attemptID, widget }: Props) {
  const source = widget.sources[0], context = useDashboardFilters(), client = useQueryClient(), columns = useTableColumns(jobID, attemptID, source.name), column = slicerColumn(widget, columns);
  // Its own selection never narrows the list, otherwise the other values could not be chosen.
  const filters = tableFilterQuery(context?.filters ?? [], columns?.map(item => item.name) ?? loadedTableColumns(client, jobID, attemptID, source.name), undefined, column?.name);
  const key = ["job-table", jobID, attemptID, source.name, "values", column?.name, filters];
  const values = useQuery({ queryKey: key, queryFn: () => api.tableValues(jobID, attemptID, source.name, column!.name, withFilters(`limit=${listed}`, filters)), enabled: !!column, staleTime: 10_000, placeholderData: (previous, query) => query?.queryKey[5] === column?.name ? sameTable(key)(previous, query) : undefined });
  const target = columnTarget(column?.name ?? "", column?.type === "number" || column?.type === "integer"), title = widget.title || column?.name || source.name;
  if (columns && !column || values.isError) return <Frame title={title}><Message alert={values.isError}>{values.isError ? "The values could not be loaded." : "This table has no columns."}</Message></Frame>;
  if (!values.data) return <TableSkeleton label="Loading slicer" rows={4} className="h-full"/>;
  if (values.data.type === "number" || values.data.type === "integer") return <Frame title={title} target={target}>
    {values.data.min == null ? <Message>No values match the other filters.</Message> : <RangeFields widgetID={widget.id} target={target} minimum={values.data.min} maximum={values.data.max!}/>}
  </Frame>;
  return <Frame title={title} target={target}><ValueList widgetID={widget.id} target={target} total={values.data.total} items={values.data.items.map(item => ({ value: item.value, label: item.value, detail: item.count.toLocaleString() }))}/></Frame>;
}

function SeriesSlicer({ widget, numericSources }: Props) {
  const sources = widget.sources.flatMap(reference => numericSources.find(item => item.kind === reference.kind && item.name === reference.name) ?? []), dimension = widget.slicer_dimension ?? "series";
  const target = { scope: dimension, field: "" }, title = widget.title || { series: "Series", step: "Step", time: "Time" }[dimension];
  if (!sources.length) return <Frame title={title}><Message>{widget.sources.length ? "The selected source is no longer available for this attempt." : "Choose a table or series to filter by."}</Message></Frame>;
  if (dimension === "series") return <Frame title={title} target={target}><ValueList widgetID={widget.id} target={target} total={sources.length} items={sources.map(item => ({ value: `${item.kind}:${item.name}`, label: item.title, detail: item.unit }))}/></Frame>;
  let minimum = Infinity, maximum = -Infinity;
  for (const source of sources) for (const point of source.points) {
    const value = dimension === "step" ? point.step : point.timestamp;
    if (value != null) { minimum = Math.min(minimum, value); maximum = Math.max(maximum, value); }
  }
  return <Frame title={title} target={target}>{minimum > maximum ? <Message>{dimension === "step" ? "These series do not report steps." : "No samples yet."}</Message> : <RangeFields widgetID={widget.id} target={target} minimum={minimum} maximum={maximum}/>}</Frame>;
}

function Frame({ title, target, children }: { title: string; target?: FilterTarget; children: ReactNode }) {
  const context = useDashboardFilters(), active = target && context?.filters.some(item => filterID(item) === filterID(target));
  return <section aria-label={`${title} slicer`} className="flex h-full min-h-0 flex-col overflow-hidden rounded-md border bg-card">
    <div className="flex h-8 shrink-0 items-center gap-1 px-2.5"><h3 className="min-w-0 flex-1 truncate text-xs font-medium" title={title}>{title}</h3>
      {active && <Button type="button" variant="ghost" size="icon" className="size-6" aria-label={`Clear ${title}`} title="Clear" onClick={() => context!.clear(target)}><FilterX className="size-3.5"/></Button>}</div>
    {children}
  </section>;
}
function Message({ alert, children }: { alert?: boolean; children: ReactNode }) { return <div role={alert ? "alert" : "status"} className="grid min-h-0 flex-1 place-items-center px-3 pb-3 text-center text-xs text-muted-foreground">{children}</div>; }

type Item = { value: string; label: string; detail?: string };
function ValueList({ widgetID, target, items, total }: { widgetID: string; target: FilterTarget; items: Item[]; total: number }) {
  const context = useDashboardFilters(), [search, setSearch] = useState("");
  const selected = context?.filters.find(item => filterID(item) === filterID(target))?.values ?? [];
  // A selected value stays visible even when the other filters leave it without rows.
  const all = [...items, ...selected.filter(value => !items.some(item => item.value === value)).map(value => ({ value, label: value, detail: "0" }))];
  const term = search.trim().toLocaleLowerCase(), visible = all.filter(item => item.label.toLocaleLowerCase().includes(term));
  return <>
    {items.length > 8 && <div className="shrink-0 px-2 pb-1.5"><Input type="search" aria-label="Search values" placeholder="Search" className="h-7 text-xs" value={search} onChange={event => setSearch(event.target.value)}/></div>}
    <ul className="min-h-0 flex-1 overflow-y-auto px-1 pb-1">{visible.map(item => <li key={item.value}><label className="flex min-h-7 cursor-pointer items-center gap-2 rounded px-1.5 text-xs hover:bg-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring">
      <input type="checkbox" className="outline-none" checked={selected.includes(item.value)} disabled={!context} onChange={() => context?.toggle({ ...target, origin: widgetID }, item.value, true)}/>
      <span className="min-w-0 flex-1 truncate" title={item.label}>{item.label || "(empty)"}</span>{item.detail && <span className="shrink-0 tabular-nums text-muted-foreground">{item.detail}</span>}
    </label></li>)}
      {!visible.length && <li className="py-3 text-center text-xs text-muted-foreground">{term ? "No values match." : "No values yet."}</li>}</ul>
    {total > items.length && <p className="shrink-0 border-t px-2 py-1 text-[11px] text-muted-foreground">Showing the {items.length} most frequent of {total.toLocaleString()} values.</p>}
  </>;
}

function RangeFields({ widgetID, target, minimum, maximum }: { widgetID: string; target: FilterTarget; minimum: number; maximum: number }) {
  const id = useId(), context = useDashboardFilters(), time = target.scope === "time", current = context?.filters.find(item => filterID(item) === filterID(target));
  const [draft, setDraft] = useState({ min: "", max: "" });
  const min = current?.min, max = current?.max;
  useEffect(() => { const write = (value?: number) => value == null ? "" : time ? localTime(value) : String(value); setDraft({ min: write(min), max: write(max) }); }, [min, max, time]);
  const read = (text: string) => { if (!text) return undefined; const value = time ? new Date(text).getTime() : Number(text); return Number.isFinite(value) ? value : undefined; };
  const next = { min: read(draft.min), max: read(draft.max) }, invalid = next.min != null && next.max != null && next.min > next.max;
  const apply = () => {
    // The field has no milliseconds, so an untouched bound must keep its exact value.
    const bound = (key: "min" | "max") => time && current?.[key] != null && localTime(current[key]) === draft[key] ? current[key] : next[key];
    const filter: DashboardFilter = { ...target, origin: widgetID, min: bound("min"), max: bound("max") };
    if (!invalid && (filter.min !== min || filter.max !== max)) context?.set(filter);
  };
  const format = (value: number) => time ? new Date(value).toLocaleString() : new Intl.NumberFormat(undefined, { maximumSignificantDigits: 6 }).format(value);
  return <form className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2.5 pb-2" onSubmit={event => { event.preventDefault(); apply(); }}>
    <div className="flex flex-wrap gap-2">{(["min", "max"] as const).map(key => <label key={key} className="min-w-24 flex-1 text-[11px] text-muted-foreground">{key === "min" ? "From" : "To"}
      <Input type={time ? "datetime-local" : "number"} step={time ? 1 : "any"} className="mt-0.5 h-7 px-2 text-xs" placeholder={time ? undefined : format(key === "min" ? minimum : maximum)} value={draft[key]} disabled={!context} aria-invalid={invalid} aria-describedby={`${id}-note`} onChange={event => setDraft(value => ({ ...value, [key]: event.target.value }))} onBlur={apply}/></label>)}</div>
    <p id={`${id}-note`} role={invalid ? "alert" : undefined} className={invalid ? "text-[11px] text-destructive" : "text-[11px] text-muted-foreground"}>{invalid ? "From must not be greater than To." : `Data from ${format(minimum)} to ${format(maximum)}.`}</p>
    <button type="submit" className="sr-only" tabIndex={-1}>Apply range</button>
  </form>;
}
function localTime(value: number) { const date = new Date(value); return new Date(value - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 19); }
