import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * Header of detail and creation pages. List pages have none: the navigation already
 * names them and their action lives in the table header.
 */
export function PageHeader({ title, parent, badges, description, actions, children, hangingBack = false, className }: {
  title: string;
  /** The list this page belongs to. */
  parent?: { to: string; label: string };
  badges?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  /** Puts the way back in the page margin on wide screens, for pages that use the full width. */
  hangingBack?: boolean;
  className?: string;
}) {
  const back = parent && `Back to ${parent.label.toLowerCase()}`;
  const link = (classes: string) => parent && <Tooltip><TooltipTrigger asChild><Button asChild variant="ghost" size="icon" className={cn("size-8", classes)}><Link to={parent.to} aria-label={back}><ArrowLeft className="size-4"/></Link></Button></TooltipTrigger><TooltipContent side="right">{back}</TooltipContent></Tooltip>;
  return <header className={cn("flex flex-wrap items-start justify-between gap-3", className)}>
    <div className="flex min-w-0 max-w-full items-start gap-2">
      {link(hangingBack ? "-ml-2 lg:fixed lg:top-6 lg:z-20 lg:ml-0 lg:-translate-x-11" : "-ml-2")}
      <div className="min-w-0"><div className="flex min-h-8 min-w-0 items-center gap-3"><h1 className="truncate text-xl font-semibold">{title}</h1>{badges}</div>
        {description && <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">{description}</div>}</div>
    </div>
    {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
    {children}
  </header>;
}
