import { Command as Primitive } from "cmdk";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

export function Command({ className, ...props }: React.ComponentProps<typeof Primitive>) { return <Primitive className={cn("flex h-full w-full flex-col overflow-hidden rounded-lg bg-popover text-popover-foreground", className)} {...props}/>; }
export function CommandInput({ className, ...props }: React.ComponentProps<typeof Primitive.Input>) {
  return <div className="flex items-center gap-2 border-b px-3 pr-10"><Search className="size-4 shrink-0 text-muted-foreground" aria-hidden/><Primitive.Input className={cn("h-11 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground", className)} {...props}/></div>;
}
export function CommandList({ className, ...props }: React.ComponentProps<typeof Primitive.List>) { return <Primitive.List className={cn("max-h-[min(24rem,60dvh)] scroll-py-1 overflow-y-auto overflow-x-hidden p-1", className)} {...props}/>; }
export function CommandEmpty(props: React.ComponentProps<typeof Primitive.Empty>) { return <Primitive.Empty className="py-8 text-center text-sm text-muted-foreground" {...props}/>; }
export function CommandGroup({ className, ...props }: React.ComponentProps<typeof Primitive.Group>) { return <Primitive.Group className={cn("[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground", className)} {...props}/>; }
export function CommandItem({ className, ...props }: React.ComponentProps<typeof Primitive.Item>) { return <Primitive.Item className={cn("flex cursor-default select-none items-center gap-2.5 rounded-md px-2 py-2 text-sm outline-none data-[selected=true]:bg-accent data-[disabled=true]:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground", className)} {...props}/>; }
