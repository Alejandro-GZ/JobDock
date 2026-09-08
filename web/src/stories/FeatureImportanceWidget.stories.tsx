import { fn } from "storybook/test";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { FeatureImportanceWidget } from "@/components/feature-importance-widget";
import { widget } from "./support/data";
import { interactiveWidget } from "./support/widget-story";

const meta = {
  title: "Widgets/FeatureImportanceWidget", component: FeatureImportanceWidget, parameters: { widget: true },
  args: { onUpdate: fn(), jobID: "story-job", attemptID: "story-attempt", widget: { ...widget("feature_importance"),  } },
  render: interactiveWidget(FeatureImportanceWidget),
} satisfies Meta<typeof FeatureImportanceWidget>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const SignedWithLongLabels: Story = { args: { widget: widget("feature_importance", "importance-signed") } };
export const MagnitudeWithLongLabels: Story = { args: { widget: { ...widget("feature_importance", "importance-signed"), feature_importance_absolute: true, feature_importance_top_n: 10 } } };
export const SinglePoint: Story = { args: { widget: widget("feature_importance", "importance-single") } };
export const ZeroValues: Story = { args: { widget: widget("feature_importance", "importance-zero") } };
export const Loading: Story = { args: { widget: widget("feature_importance", "fixture-loading") } };
export const Empty: Story = { args: { widget: widget("feature_importance", "grid-empty") } };
export const Error: Story = { args: { widget: widget("feature_importance", "fixture-error") } };
