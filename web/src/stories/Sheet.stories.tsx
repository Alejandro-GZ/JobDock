import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@/components/ui/button";
import { Sheet, SheetTrigger, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
const meta = { title: "UI/Sheet", component: Sheet, render: () => <Sheet><SheetTrigger asChild><Button variant="outline">Node details</Button></SheetTrigger><SheetContent><SheetHeader><SheetTitle>CPU worker</SheetTitle><SheetDescription>Resource allocation and node telemetry.</SheetDescription></SheetHeader><div className="p-5 text-sm">8 CPU cores · 16 GiB memory · Online</div></SheetContent></Sheet> } satisfies Meta<typeof Sheet>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
