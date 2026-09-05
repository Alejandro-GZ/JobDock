import { fn } from "storybook/test";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { TabularChartWidget } from "@/components/tabular-chart-widget";
import { widget } from "./support/data";
import { interactiveWidget } from "./support/widget-story";

const meta = {
  title: "Widgets/TabularChartWidget", component: TabularChartWidget, parameters: { widget: true },
  args: { onUpdate: fn(), jobID: "story-job", attemptID: "story-attempt", widget: { ...widget("pie_chart"),  } },
  render: interactiveWidget(TabularChartWidget),
} satisfies Meta<typeof TabularChartWidget>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Donut: Story = { args: { widget: widget("donut_chart", "pie_chart") } };
