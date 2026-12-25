import { useQueries, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api";
import type { DashboardWidget } from "@/lib/dashboard-widgets";
import { evaluationChart, type CurveType } from "@/lib/charts/evaluation";
import { chartResult } from "@/lib/charts/model";
import { tableFilterQuery } from "@/lib/dashboard-filters";
import { chartRows, loadedTableColumns, sameTable, useDashboardFilters, withFilters } from "@/lib/use-dashboard-filters";
import { ChartState } from "./charts/chart-state";
import { EvaluationChart } from "./charts/evaluation-chart";

export function EvaluationCurveWidget({ jobID, attemptID, widget, colors = [] }: { jobID: string; attemptID: string; widget: DashboardWidget; colors?: readonly string[] }) {
  const sources = widget.sources.filter(source => source.kind === "table").slice(0, 8);
  const client = useQueryClient(), shared = useDashboardFilters()?.filters ?? [];
  const queries = useQueries({ queries: sources.map(source => {
    const filters = shared.length ? tableFilterQuery(shared, loadedTableColumns(client, jobID, attemptID, source.name), widget.id) : "", key = ["job-table", jobID, attemptID, source.name, "curve", filters];
    return { queryKey: key, queryFn: () => api.table(jobID, attemptID, source.name, withFilters(chartRows, filters)), staleTime: 10_000, placeholderData: sameTable(key) };
  }) });
  const model = evaluationChart(widget.type as CurveType, queries.flatMap((query, index) => query.data ? [{ name: sources[index].name, table: query.data }] : []), colors, widget.appearance?.series);
  const result = chartResult({ isLoading: queries.some(query => query.isLoading), isError: queries.some(query => query.isError) }, model, "No compatible curve points.");
  return <ChartState result={result}>{model => <EvaluationChart model={model}/>}</ChartState>;
}
