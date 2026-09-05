import type { Meta, StoryObj } from "@storybook/react-vite";
import { DistributionWidget } from "@/components/distribution-widget";
import { distribution } from "./support/data";
const meta = { title: "Widgets/DistributionWidget", component: DistributionWidget, args: { type: "histogram", items: [distribution] }, parameters: { widget: true } } satisfies Meta<typeof DistributionWidget>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Boxplot: Story = { args: { type: "boxplot" } };
export const Violin: Story = { args: { type: "violin" } };
