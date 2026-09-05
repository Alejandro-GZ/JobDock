import type { Meta, StoryObj } from "@storybook/react-vite";
import { HeartbeatIndicator } from "@/components/heartbeat-indicator";
import { timestamp } from "./support/data";
const meta = { title: "Monitoring/HeartbeatIndicator", component: HeartbeatIndicator, args: { status: "ONLINE", lastHeartbeat: timestamp } } satisfies Meta<typeof HeartbeatIndicator>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Offline: Story = { args: { status: "OFFLINE" } };
export const Degraded: Story = { args: { status: "DEGRADED" } };
