import { fn } from "storybook/test";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { ShapSummaryWidget } from "@/components/shap-summary-widget";
import { widget } from "./support/data";
import { interactiveWidget } from "./support/widget-story";

const meta = {
  title: "Widgets/ShapSummaryWidget", component: ShapSummaryWidget, parameters: { widget: true },
  args: { onUpdate: fn(), jobID: "story-job", attemptID: "story-attempt", widget: { ...widget("shap_summary"),  } },
  render: interactiveWidget(ShapSummaryWidget),
} satisfies Meta<typeof ShapSummaryWidget>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Attributions: Story = { args: { widget: widget("shap_summary", "shap-attributions") } };
