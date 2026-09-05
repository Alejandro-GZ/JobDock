import type { Meta, StoryObj } from "@storybook/react-vite";
import { Cpu } from "lucide-react";
import { ResourceGauge } from "@/components/resource-gauge";
const meta = { title: "Monitoring/ResourceGauge", component: ResourceGauge, args: { label: "CPU", value: 3, total: 8, display: "3 / 8 cores", icon: Cpu }, decorators: [(Story) => <div style={{ width: 260, height: 190 }}><Story /></div>] } satisfies Meta<typeof ResourceGauge>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const HighUsage: Story = { args: { value: 7.5, display: "7.5 / 8 cores" } };
export const Unavailable: Story = { args: { total: 0, value: 0, display: "No telemetry" } };
