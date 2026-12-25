import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, Copy, Terminal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Build output that follows new lines until the reader scrolls up. */
export function BuildLog({ text, live }: { text: string; live: boolean }) {
  const output = useRef<HTMLPreElement>(null), [following, setFollowing] = useState(true);
  useEffect(() => { if (following && output.current) output.current.scrollTop = output.current.scrollHeight; }, [text, following]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast.success("Build log copied"); }
    catch { toast.error("Clipboard is unavailable"); }
  };
  return <section className="flex min-h-80 flex-col overflow-hidden rounded-md border bg-card">
    <div className="flex h-11 items-center gap-2 border-b pl-4 pr-2"><Terminal className="size-4"/><h2 className="text-sm font-medium">Build log</h2>
      <div className="ml-auto flex items-center gap-1">
        {live && !following && <Button variant="ghost" size="sm" onClick={() => setFollowing(true)}><ArrowDownToLine className="size-4"/>Follow</Button>}
        <Button variant="ghost" size="icon" className="size-8" title="Copy log" aria-label="Copy log" disabled={!text} onClick={() => void copy()}><Copy className="size-4"/></Button>
      </div>
    </div>
    <pre ref={output} tabIndex={0} aria-label="Build output" onScroll={event => { const box = event.currentTarget; setFollowing(box.scrollHeight - box.scrollTop - box.clientHeight < 24); }} className="max-h-[60dvh] min-h-0 flex-1 overflow-auto whitespace-pre-wrap bg-zinc-950 p-4 font-mono text-xs leading-5 text-zinc-100">{text || (live ? "Waiting for build output…" : "No build output.")}</pre>
  </section>;
}
