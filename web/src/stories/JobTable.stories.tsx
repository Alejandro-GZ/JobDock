import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { JobTable } from "@/components/job-table";
import { jobs } from "./support/data";
const meta = { title: "Tables/JobTable", component: JobTable, args: { jobs, onAction: fn() } } satisfies Meta<typeof JobTable>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Empty: Story = { args: { jobs: [] } };
