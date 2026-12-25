import { cn, relative } from "@/lib/utils";

/** Relative time with the exact moment on hover. */
export function TimeAgo({ value, className, fallback = "Never" }: { value?: string | null; className?: string; fallback?: string }) {
  if (!value) return <span className={cn("text-muted-foreground", className)}>{fallback}</span>;
  return <time dateTime={value} title={new Date(value).toLocaleString()} className={cn("whitespace-nowrap", className)}>{relative(value)}</time>;
}
