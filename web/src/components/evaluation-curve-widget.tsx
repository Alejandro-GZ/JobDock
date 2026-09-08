import { useQueries } from "@tanstack/react-query";
import { api } from "@/api";
import type { DashboardWidget } from "@/lib/dashboard-widgets";
import { evaluationChart, type CurveType } from "@/lib/charts/evaluation";
import { chartResult } from "@/lib/charts/model";
import { ChartState } from "./charts/chart-state";
import { EvaluationChart } from "./charts/evaluation-chart";

export function EvaluationCurveWidget({ jobID, attemptID, widget, colors = [] }: { jobID: string; attemptID: string; widget: DashboardWidget; colors?: readonly string[] }) {
  const sources = widget.sources.filter(source => source.kind === "table").slice(0, 8);
  const queries = useQueries({ queries: sources.map(source => ({
    queryKey: ["job-table", jobID, attemptID, source.name, "curve"],
    queryFn: () => api.table(jobID, attemptID, source.name, "limit=500"), staleTime: 10_000,
  })) });
  const model = evaluationChart(widget.type as CurveType, queries.flatMap((query, index) => query.data ? [{ name: sources[index].name, table: query.data }] : []), colors, widget.appearance?.series);
  const result = chartResult({ isLoading: queries.some(query => query.isLoading), isError: queries.some(query => query.isError) }, model, "No compatible curve points.");
  return <ChartState result={result}>{model => <EvaluationChart model={model}/>}</ChartState>;
}
