import type { Meta, StoryObj } from "@storybook/react-vite";
import { ConfusionMatrixWidget } from "@/components/confusion-matrix-widget";
import { matrix } from "./support/data";
const meta = { title: "Widgets/ConfusionMatrixWidget", component: ConfusionMatrixWidget, args: { matrix }, parameters: { widget: true } } satisfies Meta<typeof ConfusionMatrixWidget>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Normalized: Story = { args: { initialMode: "normalized" } };
