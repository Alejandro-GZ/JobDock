import type { Meta, StoryObj } from "@storybook/react-vite";
import { RegressionDiagnosticsWidget } from "@/components/regression-diagnostics-widget";
import { widget } from "./support/data";
import { interactiveWidget } from "./support/widget-story";

const meta = {
  title: "Widgets/RegressionDiagnosticsWidget", component: RegressionDiagnosticsWidget, parameters: { widget: true },
  args: { jobID: "story-job", attemptID: "story-attempt", widget: { ...widget("prediction_vs_actual"),  } },
  render: interactiveWidget(RegressionDiagnosticsWidget),
} satisfies Meta<typeof RegressionDiagnosticsWidget>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const SignedResiduals: Story = { args: { widget: widget("residual_plot", "regression-residuals") } };
export const Residuals: Story = { args: { widget: widget("residual_plot", "prediction_vs_actual") } };
export const Loading: Story = { args: { widget: widget("prediction_vs_actual", "fixture-loading") } };
export const Empty: Story = { args: { widget: widget("prediction_vs_actual", "grid-empty") } };
export const Error: Story = { args: { widget: widget("prediction_vs_actual", "fixture-error") } };
export const ActualBasis: Story = { args: { widget: { ...widget("residual_plot", "regression-residuals"), residual_x_axis: "actual" } } };
export const ReverseWithUnits: Story = { args: { widget: { ...widget("residual_plot", "regression-reverse"), residual_x_axis: "actual" } } };
export const SinglePoint: Story = { args: { widget: widget("prediction_vs_actual", "regression-single") } };
