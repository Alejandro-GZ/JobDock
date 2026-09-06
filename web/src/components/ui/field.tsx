import type { ComponentProps } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

// Shadcn-style field composition using JobDock's existing label and tokens.
export function Field({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("space-y-1.5", className)} {...props}/>;
}
export const FieldLabel = Label;
export function FieldDescription({ className, ...props }: ComponentProps<"p">) {
  return <p className={cn("text-xs text-muted-foreground", className)} {...props}/>;
}
export function FieldError({ className, children, ...props }: ComponentProps<"p">) {
  if (!children) return null;
  return <p role="alert" className={cn("text-sm text-destructive", className)} {...props}>{children}</p>;
}
