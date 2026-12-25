import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Outline for a state that replaces a whole list instead of sitting inside its card. */
export const framedState = "rounded-lg border border-dashed";

/** Centered message where there is nothing to show: says why, and what to do about it. */
export function EmptyState({ icon: Icon, title, description, action, secondaryAction, className }: { icon: LucideIcon; title: string; description?: ReactNode; action?: ReactNode; secondaryAction?: ReactNode; className?: string }) {
  return <div className={cn("grid min-h-64 place-items-center px-6 py-10", className)}><div className="flex max-w-sm flex-col items-center text-center">
    <span className="mb-3 grid size-10 place-items-center rounded-full bg-muted"><Icon className="size-5 text-muted-foreground" aria-hidden/></span>
    <h2 className="text-sm font-medium">{title}</h2>
    {description && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}
    {(action || secondaryAction) && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}{secondaryAction}</div>}
  </div></div>;
}
