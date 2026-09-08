import { useEffect, useRef, type CSSProperties } from "react";
import { init, type ECharts, type EChartsOption } from "echarts";
import { useMotionPreference } from "@/lib/motion";
import { cn } from "@/lib/utils";

export type EChartProps = {
  option: EChartsOption;
  label: string;
  theme?: Parameters<typeof init>[1];
  renderer?: "canvas" | "svg";
  loading?: boolean;
  className?: string;
  style?: CSSProperties;
};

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
export function EChart({ option, label, theme, renderer = "svg", loading = false, className, style }: EChartProps) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<ECharts | null>(null);
  const reduced = useMotionPreference();
  const latest = useRef({ option, loading, reduced });

  useEffect(() => {
    latest.current = { option, loading, reduced };
    if (instance.current) apply(instance.current, latest.current);
  }, [option, loading, reduced]);

  useEffect(() => {
    const element = host.current!;
    let disposed = false;
    const resize = () => {
      if (disposed || element.clientWidth <= 0 || element.clientHeight <= 0) return;
      if (!instance.current) {
        instance.current = init(element, theme, { renderer });
        apply(instance.current, latest.current);
      } else {
        instance.current.resize({ animation: { duration: 0 } });
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();
    return () => {
      disposed = true;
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

function apply(chart: ECharts, { option, loading, reduced }: { option: EChartsOption; loading: boolean; reduced: boolean }) {
  chart.setOption(withReducedMotion(option, reduced), { notMerge: true });
  if (loading) chart.showLoading("default", { text: "Loading chart", showSpinner: !reduced });
  else chart.hideLoading();
}
