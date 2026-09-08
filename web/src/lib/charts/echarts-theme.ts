const tokenNames = ["card", "foreground", "muted-foreground", "muted", "border", "popover", "popover-foreground", "primary", "ring", "chart-1", "chart-2", "chart-3", "chart-4", "chart-5"] as const;
type Colors = Record<typeof tokenNames[number], string>;

/** All engine colors come from the design system, including hover and loading. */
export function createJobDockEChartsTheme(colors: Colors, fontFamily: string, darkMode: boolean) {
  const axis = {
    axisLine: { lineStyle: { color: colors.border } },
    axisTick: { lineStyle: { color: colors.border } },
    axisLabel: { color: colors["muted-foreground"] },
    nameTextStyle: { color: colors["muted-foreground"] },
    splitLine: { lineStyle: { color: colors.border } },
    minorSplitLine: { lineStyle: { color: colors.border } },
    splitArea: { areaStyle: { color: [colors.card, colors.muted] } },
  };
  const emphasis = { itemStyle: { borderColor: colors.ring, borderWidth: 2 }, lineStyle: { color: colors.ring }, label: { color: colors.foreground } };
  return {
    theme: {
      darkMode, backgroundColor: colors.card,
      color: [colors["chart-1"], colors["chart-2"], colors["chart-3"], colors["chart-4"], colors["chart-5"]],
      textStyle: { color: colors.foreground, fontFamily },
      title: { textStyle: { color: colors.foreground }, subtextStyle: { color: colors["muted-foreground"] } },
      grid: { borderColor: colors.border, backgroundColor: colors.card },
      markLine: { lineStyle: { color: colors["muted-foreground"] } },
      categoryAxis: axis, valueAxis: axis, timeAxis: axis, logAxis: axis,
      legend: { textStyle: { color: colors.foreground }, inactiveColor: colors["muted-foreground"], pageTextStyle: { color: colors.foreground } },
      tooltip: { backgroundColor: colors.popover, borderColor: colors.border, textStyle: { color: colors["popover-foreground"] } },
      axisPointer: { lineStyle: { color: colors.border }, crossStyle: { color: colors.border }, label: { backgroundColor: colors.popover, color: colors["popover-foreground"] } },
      line: { emphasis }, bar: { emphasis }, scatter: { emphasis }, heatmap: { emphasis }, pie: { emphasis },
    },
    loading: { color: colors.primary, textColor: colors.foreground, maskColor: colors.card },
  };
}

/** Resolve CSS variables/OKLCH to sRGB: ECharts' color math needs numeric colors. */
export function readJobDockEChartsTheme(element: HTMLElement) {
  const probe = document.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;width:0;height:0";
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  element.appendChild(probe);
  try {
    const colors = Object.fromEntries(tokenNames.map(token => {
      probe.style.color = `var(--${token})`;
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = getComputedStyle(probe).color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return [token, `rgba(${r}, ${g}, ${b}, ${a / 255})`];
    })) as Colors;
    return createJobDockEChartsTheme(colors, getComputedStyle(element).fontFamily, element.closest(".dark, .light")?.classList.contains("dark") ?? false);
  } finally { probe.remove(); }
}
