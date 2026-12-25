import { useEffect, useRef } from "react";
import type { LucideIcon } from "lucide-react";

export type Command = { label: string; icon: LucideIcon; run: () => void; keywords?: string; destructive?: boolean };
export type CommandGroup = { heading: string; commands: Command[] };

const groups = new Map<symbol, { current: CommandGroup }>();
/** What the pages on screen offer right now. The palette reads it while it is open. */
export function pageCommands(): CommandGroup[] { return [...groups.values()].map(group => group.current).filter(group => group.commands.length); }

/** Adds this page's actions to the command palette for as long as it is mounted. */
export function usePageCommands(heading: string, commands: Command[]) {
  const latest = useRef({ heading, commands });
  latest.current = { heading, commands };
  useEffect(() => {
    const id = Symbol("page commands");
    groups.set(id, latest);
    return () => { groups.delete(id); };
  }, []);
}

/** Every word has to appear somewhere; names that start with the text come first. */
export function matchCommands<T>(items: T[], query: string, text: (item: T) => string, limit = Infinity): T[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return items.slice(0, limit);
  const starts: T[] = [], rest: T[] = [];
  for (const item of items) {
    const value = text(item).toLowerCase();
    if (words.every(word => value.includes(word))) (value.startsWith(words[0]) ? starts : rest).push(item);
  }
  return [...starts, ...rest].slice(0, limit);
}
