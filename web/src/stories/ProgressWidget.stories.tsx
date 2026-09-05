import type { Meta, StoryObj } from "@storybook/react-vite";
import { ProgressWidget } from "@/components/progress-widget";
import { progress } from "./support/data";
const meta = { title: "Widgets/ProgressWidget", component: ProgressWidget, args: { state: progress }, parameters: { widget: true } } satisfies Meta<typeof ProgressWidget>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Complete: Story = { args: { state: { ...progress, global_progress: 1, current: undefined, reached: ["Prepare", "Training", "Evaluate"] } } };
