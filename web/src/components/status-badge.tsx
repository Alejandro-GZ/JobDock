import { Ban, Check, CircleAlert, CircleDashed, CircleOff, Clock, Download, Hammer, Pause, Play, Rocket, ScanSearch, Send, Square, TriangleAlert, Trash2, Unplug, Wifi, X, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const tones = {
  neutral: { badge: "border-zinc-500/30 bg-zinc-500/10 text-zinc-700 dark:text-zinc-300", dot: "bg-zinc-400", text: "text-muted-foreground" },
  info: { badge: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300", dot: "bg-blue-500", text: "text-blue-500" },
  progress: { badge: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300", dot: "bg-violet-500", text: "text-violet-500" },
  starting: { badge: "border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300", dot: "bg-cyan-500", text: "text-cyan-500" },
  success: { badge: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500", text: "text-emerald-500" },
  warning: { badge: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300", dot: "bg-amber-500", text: "text-amber-500" },
  danger: { badge: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300", dot: "bg-red-500", text: "text-red-500" },
} as const;
type Status = { tone: keyof typeof tones; icon: LucideIcon; working?: boolean };

/** Every status shown in the app: jobs, attempts, builds, nodes, tokens and telemetry. */
const statuses: Record<string, Status> = {
  QUEUED: { tone: "neutral", icon: Clock },
  ASSIGNED: { tone: "progress", icon: Send, working: true },
  PULLING_IMAGE: { tone: "warning", icon: Download, working: true },
  STARTING: { tone: "starting", icon: Rocket, working: true },
  RUNNING: { tone: "info", icon: Play, working: true },
  STOPPING: { tone: "warning", icon: Square, working: true },
  DELETING: { tone: "neutral", icon: Trash2, working: true },
  SUCCEEDED: { tone: "success", icon: Check },
  FAILED: { tone: "danger", icon: X },
  LOST: { tone: "danger", icon: Unplug },
  CANCELLED: { tone: "neutral", icon: Ban },
  CREATED: { tone: "neutral", icon: CircleDashed },
  ANALYZING: { tone: "progress", icon: ScanSearch, working: true },
  BUILDING: { tone: "info", icon: Hammer, working: true },
  ONLINE: { tone: "success", icon: Wifi },
  DEGRADED: { tone: "warning", icon: TriangleAlert },
  DRAINING: { tone: "info", icon: Pause },
  OFFLINE: { tone: "danger", icon: Unplug },
  ACTIVE: { tone: "success", icon: Check },
  EXPIRED: { tone: "neutral", icon: Clock },
  REVOKED: { tone: "neutral", icon: Ban },
  FRESH: { tone: "success", icon: Wifi },
  STALE: { tone: "warning", icon: Clock },
  UNAVAILABLE: { tone: "neutral", icon: CircleOff },
  RESTRICTED: { tone: "neutral", icon: Ban },
};
export const knownStatuses = Object.keys(statuses);
export function statusVisual(status: string) {
  const { tone, icon, working = false } = statuses[status.toUpperCase()] ?? { tone: "neutral", icon: CircleAlert };
  return { ...tones[tone], icon, working };
}
/** API status codes read as words: PULLING_IMAGE becomes "Pulling image". */
export function statusLabel(status: string) { const words = status.replaceAll("_", " ").toLowerCase(); return words.charAt(0).toUpperCase() + words.slice(1); }

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const { badge, icon: Icon, working } = statusVisual(status);
  return <Badge variant="outline" data-status={status} className={cn("whitespace-nowrap", badge, className)}><Icon aria-hidden className={cn("size-3", working && "animate-pulse")}/>{statusLabel(status)}</Badge>;
}
