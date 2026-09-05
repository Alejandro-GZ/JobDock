import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@/components/ui/button";
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose, DialogFooter } from "@/components/ui/dialog";
const meta = { title: "UI/Dialog", component: Dialog, render: () => <Dialog><DialogTrigger asChild><Button>Configure widget</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Widget configuration</DialogTitle><DialogDescription>Choose the data displayed by this widget.</DialogDescription></DialogHeader><p className="text-sm">Source: Training metrics</p><DialogFooter><DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose><DialogClose asChild><Button>Save</Button></DialogClose></DialogFooter></DialogContent></Dialog> } satisfies Meta<typeof Dialog>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
