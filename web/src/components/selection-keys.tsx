import { useId, useState } from "react";
import { cn } from "@/lib/utils";
import type { ValueSelection } from "@/lib/use-dashboard-filters";

/**
 * Keyboard and screen reader access to the marks of a chart: one tab stop that
 * appears on focus, whatever the number of marks. Arrows move, Enter or Space
 * selects, and Ctrl, Cmd or Shift adds to the selection.
 */
export function SelectionKeys({ selection, values }: { selection?: ValueSelection; values: readonly string[] }) {
  const id = useId(), [index, setIndex] = useState(0), current = Math.min(index, values.length - 1);
  if (!selection || !values.length) return null;
  return <div role="listbox" tabIndex={0} aria-multiselectable aria-orientation="horizontal" aria-label={`Filter dashboard by ${selection.field}`} aria-activedescendant={`${id}-${current}`}
    className="group/keys pointer-events-none absolute inset-x-1 bottom-1 z-30 flex gap-1 overflow-x-auto rounded-md border bg-popover p-1 text-xs opacity-0 shadow-md outline-none focus:pointer-events-auto focus:opacity-100 focus-visible:ring-2 focus-visible:ring-ring"
    onKeyDown={event => {
      const next = { ArrowRight: current + 1, ArrowDown: current + 1, ArrowLeft: current - 1, ArrowUp: current - 1, Home: 0, End: values.length - 1 }[event.key];
      if (next != null) {
        event.preventDefault();
        const target = Math.max(0, Math.min(values.length - 1, next));
        setIndex(target);
        event.currentTarget.children[target]?.scrollIntoView({ block: "nearest", inline: "nearest" });
      } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selection.toggle(values[current], event.ctrlKey || event.metaKey || event.shiftKey);
      }
    }}>
    {values.map((value, position) => <span key={value} id={`${id}-${position}`} role="option" aria-selected={selection.selected.has(value)}
      className={cn("shrink-0 whitespace-nowrap rounded px-1.5 py-0.5", selection.selected.has(value) && "bg-primary text-primary-foreground", position === current && "ring-2 ring-inset ring-ring")}>{value}</span>)}
  </div>;
}

/** Mouse handling and highlight for one SVG mark. */
export function selectableMark(selection: ValueSelection | undefined, value: string | undefined) {
  if (!selection || value === undefined) return {};
  const selected = selection.selected.has(value);
  return {
    "data-selected": selected || undefined,
    className: "cursor-pointer",
    opacity: selection.selected.size && !selected ? .25 : 1,
    onClick: (event: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => selection.toggle(value, event.ctrlKey || event.metaKey || event.shiftKey),
  };
}
