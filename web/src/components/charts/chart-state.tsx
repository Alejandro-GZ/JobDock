import { ChartSkeleton } from "@/components/skeletons";
import type { ReactNode } from "react";
import type { ChartResult, ChartTheme } from "@/lib/charts/model";

/** Common lifecycle and theme boundary; renderers remain engine-independent. */
export function ChartState<M extends { theme: ChartTheme }>({ result, children }: { result: ChartResult<M>; children: (model: M) => ReactNode }) {
  if (result.status === "loading") return <ChartSkeleton/>;
  if (result.status !== "ready") return <div role={result.status === "error" ? "alert" : "status"} className={`grid h-full place-items-center rounded-md border text-xs ${result.status === "error" ? "text-destructive" : "text-muted-foreground"}`}>{result.message}</div>;
  const theme = result.model.theme;
  return <div className={`h-full min-h-0 ${theme.mode === "inherit" ? "" : theme.mode}`} style={{ background: theme.background, color: theme.foreground }}>{children(result.model)}</div>;
}
