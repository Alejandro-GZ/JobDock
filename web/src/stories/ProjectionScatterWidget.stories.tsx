import { fn } from "storybook/test";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { ProjectionScatterWidget } from "@/components/projection-scatter-widget";
import { widget } from "./support/data";
import { interactiveWidget } from "./support/widget-story";

const meta = {
  title: "Widgets/ProjectionScatterWidget", component: ProjectionScatterWidget, parameters: { widget: true },
  args: { onUpdate: fn(), jobID: "story-job", attemptID: "story-attempt", widget: { ...widget("embedding_scatter"),  } },
  render: interactiveWidget(ProjectionScatterWidget),
} satisfies Meta<typeof ProjectionScatterWidget>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Clusters: Story = { args: { widget: widget("cluster_scatter", "embedding_scatter") } };
