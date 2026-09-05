import type { Meta, StoryObj } from "@storybook/react-vite";
import { EvaluationCurveWidget } from "@/components/evaluation-curve-widget";
import { widget } from "./support/data";
import { interactiveWidget } from "./support/widget-story";

const meta = {
  title: "Widgets/EvaluationCurveWidget", component: EvaluationCurveWidget, parameters: { widget: true },
  args: { jobID: "story-job", attemptID: "story-attempt", widget: { ...widget("roc_curve"),  } },
  render: interactiveWidget(EvaluationCurveWidget),
} satisfies Meta<typeof EvaluationCurveWidget>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const PrecisionRecall: Story = { args: { widget: widget("precision_recall_curve") } };
export const Calibration: Story = { args: { widget: widget("calibration_curve") } };
export const MultipleModels: Story = { args: { widget: { ...widget("roc_curve"), sources: [{ kind: "table", name: "roc-model-a" }, { kind: "table", name: "roc-model-b" }] } } };
export const PRFixture: Story = { args: { widget: widget("precision_recall_curve", "pr-model-a") } };
export const CalibrationFixture: Story = { args: { widget: widget("calibration_curve", "calibration-model-a") } };
