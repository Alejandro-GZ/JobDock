import { useEffect, useRef, type CSSProperties } from "react";
import type { ECharts, EChartsOption, ECElementEvent } from "echarts";
import { init } from "@/lib/charts/echarts";
import { useMotionPreference } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { readJobDockEChartsTheme } from "@/lib/charts/echarts-theme";

export type EChartProps = {
  option: EChartsOption;
  label: string;
  theme?: Parameters<typeof init>[1];
  renderer?: "canvas" | "svg";
  loading?: boolean;
  className?: string;
  style?: CSSProperties;
  onClick?: (event: ECElementEvent) => void;
};

/** Whether a click adds to the selection, as in the rest of the dashboard. */
export function additiveClick(event: ECElementEvent) {
  const native = event.event?.event as MouseEvent | undefined;
  return !!native && (native.ctrlKey || native.metaKey || native.shiftKey);
}

/** Return a new option; callers retain ownership of their data and settings. */
export function withReducedMotion(option: EChartsOption, reduced: boolean): EChartsOption {
  if (!reduced) return option;
  const series = option.series;
  return {
    ...option, animation: false, animationDuration: 0, animationDurationUpdate: 0,
    series: series == null ? series : Array.isArray(series)
      ? series.map(series => ({ ...series, animation: false, universalTransition: false }))
      : { ...series, animation: false, universalTransition: false },
  };
}

/** Internal engine boundary. Pass a complete option; updates replace old series. */
export function EChart({ option, label, theme, renderer = "svg", loading = false, className, style, onClick }: EChartProps) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<ReturnType<typeof init> | null>(null);
  const loadingTheme = useRef<Record<string, string>>({});
  const reduced = useMotionPreference();
  const latest = useRef({ option, loading, reduced });
  const clickHandler = useRef(onClick);
  useEffect(() => { clickHandler.current = onClick; }, [onClick]);

  useEffect(() => {
    latest.current = { option, loading, reduced };
    if (instance.current) apply(instance.current, latest.current, loadingTheme.current);
  }, [option, loading, reduced]);

  useEffect(() => {
    const element = host.current!;
    let disposed = false;
    let resolved = theme == null ? readJobDockEChartsTheme(element) : undefined;
    loadingTheme.current = resolved?.loading ?? {};
    const updateTheme = () => {
      if (disposed || theme != null) return;
      const next = readJobDockEChartsTheme(element);
      if (JSON.stringify(next) === JSON.stringify(resolved)) return;
      resolved = next;
      loadingTheme.current = next.loading;
      if (instance.current) {
        instance.current.setTheme(next.theme, { silent: true });
        if (latest.current.loading) showLoading(instance.current, latest.current.reduced, next.loading);
      }
    };
    const themeObserver = new MutationObserver(updateTheme);
    if (theme == null) {
      for (let ancestor: HTMLElement | null = element; ancestor; ancestor = ancestor.parentElement) {
        themeObserver.observe(ancestor, { attributes: true, attributeFilter: ["class", "style"] });
      }
    }
    const resize = () => {
      if (disposed || element.clientWidth <= 0 || element.clientHeight <= 0) return;
      if (!instance.current) {
        instance.current = init(element, theme ?? resolved?.theme, { renderer });
        instance.current.on("click", (event: ECElementEvent) => clickHandler.current?.(event));
        apply(instance.current, latest.current, loadingTheme.current);
      } else {
        instance.current.resize({ animation: { duration: 0 } });
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();
    return () => {
      disposed = true;
      themeObserver.disconnect();
      observer.disconnect();
      instance.current?.dispose();
      instance.current = null;
    };
  }, [theme, renderer]);

  return <div className={cn("relative min-w-0", className)} style={{ height: 320, ...style }} aria-busy={loading}>
    <div ref={host} role="img" aria-label={label} className="h-full w-full"/>
    {loading && <span role="status" className="sr-only">Loading chart</span>}
  </div>;
}

function showLoading(chart: Pick<ECharts, "setOption" | "showLoading" | "hideLoading">, reduced: boolean, colors: Record<string, string>) {
  chart.showLoading("default", { text: "Loading chart", showSpinner: !reduced, ...colors });
}

function apply(chart: Pick<ECharts, "setOption" | "showLoading" | "hideLoading">, { option, loading, reduced }: { option: EChartsOption; loading: boolean; reduced: boolean }, colors: Record<string, string>) {
  chart.setOption(withReducedMotion(option, reduced), { notMerge: true });
  if (loading) showLoading(chart, reduced, colors);
  else chart.hideLoading();
}
