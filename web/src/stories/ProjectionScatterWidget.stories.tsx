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
export const MediumDataset: Story = { args: { widget: widget("embedding_scatter", "projection-medium") } };
export const SinglePoint: Story = { args: { widget: widget("embedding_scatter", "projection-single") } };
export const Clusters: Story = { args: { widget: widget("cluster_scatter", "embedding_scatter") } };
export const LargeDataset: Story = { args: { widget: widget("embedding_scatter", "projection-large") } };
export const Empty: Story = { args: { widget: widget("embedding_scatter", "projection-empty") } };
export const Loading: Story = { args: { widget: widget("embedding_scatter", "fixture-loading") } };
export const Error: Story = { args: { widget: widget("embedding_scatter", "fixture-error") } };
