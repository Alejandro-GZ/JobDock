import type { Meta, StoryObj } from "@storybook/react-vite";
import { knownStatuses, StatusBadge } from "@/components/status-badge";

const meta = { title: "UI/StatusBadge", component: StatusBadge, args: { status: "RUNNING" } } satisfies Meta<typeof StatusBadge>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const AllStatuses: Story = { render: () => <div className="flex max-w-lg flex-wrap gap-2">{knownStatuses.map(status => <StatusBadge key={status} status={status}/>)}</div> };
export const UnknownStatus: Story = { args: { status: "SOMETHING_NEW" } };
