import { StrictMode, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { EChart } from "@/components/charts/echart";
import { Button } from "@/components/ui/button";
import type { EChartsOption } from "echarts";
import { useTheme } from "@/components/theme-provider";
import { TitleComponent } from "echarts/components";
import { use } from "@/lib/charts/echarts";

// The widgets draw their titles outside the chart; only these previews need one inside.
use([TitleComponent]);

const option: EChartsOption = { animation: false, title: { text: "Engine preview" }, grid: { left: 45, right: 20, bottom: 35 }, xAxis: { type: "category", data: ["A", "B", "C"] }, yAxis: { type: "value" }, series: [{ type: "bar", data: [10, 25, 15] }] };
const meta = { title: "Charts/EChart", component: EChart, args: { option, label: "Engine preview" } } satisfies Meta<typeof EChart>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Basic: Story = {};
export const Loading: Story = { args: { loading: true } };
export const Dark: Story = { args: { theme: "dark" } };
export const Canvas: Story = { args: { renderer: "canvas" } };
export const Empty: Story = { args: { option: { title: { text: "No samples" }, series: [] } } };
export const Lifecycle: Story = { render: () => <StrictMode><LifecycleDemo/></StrictMode> };
export const JobDockTheme: Story = { render: () => <ThemeDemo/> };

const themedOption: EChartsOption = {
  ...option, title: { text: "JobDock theme", top: 4 }, grid: { left: 45, right: 20, top: 75, bottom: 35 },
  legend: { top: 34 }, tooltip: { trigger: "axis", confine: true, className: "echart-theme-tooltip" },
  series: [{ name: "Training", type: "bar", data: [10, 25, 15] }, { name: "Validation", type: "line", data: [20, 15, 30] }],
};
function ThemeDemo() {
  const { setTheme } = useTheme();
  return <div>
    <div className="mb-3 flex gap-2">
      <Button onClick={() => setTheme("light")}>Light</Button>
      <Button onClick={() => setTheme("dark")}>Dark</Button>
      <Button onClick={() => setTheme("system")}>System</Button>
    </div>
    <EChart label="Themed SVG" option={themedOption}/>
    <EChart label="Themed canvas" option={themedOption} renderer="canvas"/>
  </div>;
}

function LifecycleDemo() {
  const [mounted, setMounted] = useState(true);
  const [hidden, setHidden] = useState(true);
  const [loading, setLoading] = useState(false);
  const [dark, setDark] = useState(false);
  const [updated, setUpdated] = useState(false);
  return <div>
    <div className="mb-3 flex flex-wrap gap-2">
      <Button onClick={() => setMounted(value => !value)}>Toggle mount</Button>
      <Button onClick={() => setHidden(value => !value)}>Toggle visibility</Button>
      <Button onClick={() => setLoading(value => !value)}>Toggle loading</Button>
      <Button onClick={() => setDark(value => !value)}>Toggle theme</Button>
      <Button onClick={() => setUpdated(value => !value)}>Update option</Button>
    </div>
    {mounted && <div style={{ display: hidden ? "none" : "block" }}><EChart label="Lifecycle preview" theme={dark ? "dark" : undefined} loading={loading}
      option={updated ? { ...option, title: { text: "Updated preview" }, series: [{ type: "line", data: [30, 5, 20] }] } : option}/></div>}
  </div>;
}
