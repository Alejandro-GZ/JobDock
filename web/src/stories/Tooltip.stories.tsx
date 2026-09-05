import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
const meta = { title: "UI/Tooltip", component: Tooltip, render: () => <Tooltip><TooltipTrigger asChild><Button variant="outline">CPU allocation</Button></TooltipTrigger><TooltipContent>Reserved CPU cores for this job</TooltipContent></Tooltip> } satisfies Meta<typeof Tooltip>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
