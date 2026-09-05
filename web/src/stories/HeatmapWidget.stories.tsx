import type { Meta, StoryObj } from "@storybook/react-vite";
import { HeatmapWidget } from "@/components/heatmap-widget";
import { matrix } from "./support/data";
const meta = { title: "Widgets/HeatmapWidget", component: HeatmapWidget, args: { matrix }, parameters: { widget: true } } satisfies Meta<typeof HeatmapWidget>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Correlation: Story = { args: { correlation: true, matrix: { ...matrix, name: "Correlation", values: [[1, .4, -.3], [.4, 1, .2], [-.3, .2, 1]] } } };
