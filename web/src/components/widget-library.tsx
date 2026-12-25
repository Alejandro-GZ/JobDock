import { useMemo, useState, type DragEvent } from "react";
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { widgetCatalog, widgetCategoryLabels, type DashboardWidgetType, type WidgetCatalogCategory } from "@/lib/dashboard-widgets";
import { widgetIcons } from "@/lib/widget-icons";

export function WidgetLibrary({ open, onToggle, hasData, onAdd, onDragStart, onDragEnd }: {
  open: boolean;
  onToggle: () => void;
  hasData: (type: DashboardWidgetType) => boolean;
  onAdd: (type: DashboardWidgetType) => void;
  onDragStart: (event: DragEvent<HTMLElement>, type: DashboardWidgetType) => void;
  onDragEnd: () => void;
}) {
  const [search, setSearch] = useState(""), [onlyAvailable, setOnlyAvailable] = useState(false);
  const available = useMemo(() => new Set(widgetCatalog.filter(item => hasData(item.type)).map(item => item.type)), [hasData]);
  const term = search.trim().toLowerCase();
  const visible = widgetCatalog.filter(item => (!onlyAvailable || available.has(item.type)) && `${item.label} ${item.description} ${widgetCategoryLabels[item.category]}`.toLowerCase().includes(term));
  const categories = (Object.keys(widgetCategoryLabels) as WidgetCatalogCategory[]).filter(category => visible.some(item => item.category === category));
  return <aside className={cn("relative z-10 flex shrink-0 flex-col border-r bg-background transition-[width] motion-reduce:transition-none", open ? "w-60" : "w-11")} aria-label="Widget library">
    <div className="flex h-11 shrink-0 items-center gap-2 px-1.5">
      {open && <h2 className="flex-1 pl-1.5 text-sm font-semibold">Add a widget</h2>}
      <Button variant="ghost" size="icon" className="size-8" onClick={onToggle} aria-label={open ? "Collapse widget library" : "Expand widget library"}>{open ? <ChevronLeft className="size-4"/> : <ChevronRight className="size-4"/>}</Button>
    </div>
    {open && <>
      <div className="shrink-0 space-y-2 border-b px-3 pb-3">
        <div className="relative"><Search className="absolute left-2.5 top-2 size-4 text-muted-foreground" aria-hidden/><Input type="search" aria-label="Search widgets" placeholder="Search widgets" className="h-8 pl-8" value={search} onChange={event => setSearch(event.target.value)}/></div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={onlyAvailable} onChange={event => setOnlyAvailable(event.target.checked)}/>Only with data in this attempt</label>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        {categories.map(category => <section key={category} aria-labelledby={`widget-category-${category}`}>
          <h3 id={`widget-category-${category}`} className="mb-1 text-xs font-medium text-muted-foreground">{widgetCategoryLabels[category]}</h3>
          <div className="-mx-1.5">{visible.filter(item => item.category === category).map(item => {
            const Icon = widgetIcons[item.type], ready = available.has(item.type);
            return <button type="button" key={item.type} draggable title={`${item.description}${ready ? "" : " No compatible data in this attempt yet."}`}
              onClick={() => onAdd(item.type)} onDragStart={event => onDragStart(event, item.type)} onDragEnd={onDragEnd}
              className="group/add flex h-8 w-full cursor-grab items-center gap-2 rounded-md px-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing">
              <Icon className={cn("size-4 shrink-0", ready ? "text-primary" : "text-muted-foreground/60")} aria-hidden/>
              <span className={cn("min-w-0 flex-1 truncate", !ready && "text-muted-foreground")}>{item.label}</span>
              {ready ? <Plus className="size-3.5 shrink-0 text-muted-foreground opacity-0 group-hover/add:opacity-100 group-focus-visible/add:opacity-100" aria-hidden/> : <span className="shrink-0 text-[11px] text-muted-foreground">No data</span>}
            </button>;
          })}</div>
        </section>)}
        {!visible.length && <p className="py-6 text-center text-sm text-muted-foreground">No widgets match.</p>}
      </div>
    </>}
  </aside>;
}
