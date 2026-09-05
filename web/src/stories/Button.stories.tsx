import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@/components/ui/button";
const meta = { title: "UI/Button", component: Button, args: { children: "Create job" } } satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Outline: Story = { args: { variant: "outline" } };
export const Destructive: Story = { args: { variant: "destructive", children: "Delete job" } };
export const Disabled: Story = { args: { disabled: true } };
