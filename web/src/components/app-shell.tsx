import { lazy, Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { ChevronDown, LogOut, Menu, Monitor, Moon, Search, Sun, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Separator } from "@/components/ui/separator";
import { useTheme } from "@/components/theme-provider";
import { ErrorBoundary } from "@/components/error-boundary";
import { RouteLoading } from "@/components/route-loading";
import { sectionsFor, sectionTitle } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import type { User } from "@/types";

const CommandPalette = lazy(() => import("@/components/command-palette"));
const row = "flex h-9 w-full items-center gap-3 overflow-hidden rounded-md px-4 text-sm text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
/** Text beside an icon: hidden in the narrow rail until it opens (see `rail-open` in styles.css). */
const railText = "opacity-0 transition-opacity duration-200 rail-open:opacity-100";

export function AppShell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [menu, setMenu] = useState(false), [palette, setPalette] = useState<boolean>(), { pathname } = useLocation();
  const section = sectionTitle(pathname), overview = pathname === "/", fullHeight = /^\/(jobs|nodes)\/(?!new$)[^/]+$/.test(pathname);
  useEffect(() => { document.title = `${section} · JobDock`; return () => { document.title = "JobDock"; }; }, [section]);
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      // A dialog keeps the keyboard until it is closed; the palette itself toggles.
      setPalette(open => open ? false : !document.querySelector('[role=dialog][data-state=open], [role=alertdialog][data-state=open]'));
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);
  const search = () => { setMenu(false); setPalette(true); };
  return <div className="min-h-screen bg-background">
    <a href="#main" className="sr-only z-50 rounded-md bg-background px-3 py-2 text-sm shadow-md focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
    <aside data-rail className="fixed inset-y-0 left-0 z-30 hidden w-16 flex-col overflow-hidden border-r bg-background/95 shadow-sm backdrop-blur transition-[width,box-shadow] duration-200 rail-open:w-56 rail-open:shadow-xl lg:flex">
      <Brand rail/>
      <ShellNavigation user={user} onSearch={search} rail/>
      <div className="mt-auto border-t p-2"><AccountMenu user={user} onLogout={onLogout} rail/></div>
    </aside>
    <Sheet open={menu} onOpenChange={setMenu}><SheetContent side="left" className="flex w-64 max-w-[80vw] flex-col gap-0 p-0" aria-describedby={undefined}>
      <SheetTitle className="sr-only">Navigation</SheetTitle><Brand/>
      <ShellNavigation user={user} onSearch={search} onNavigate={() => setMenu(false)}/>
      <div className="mt-auto border-t p-2"><AccountMenu user={user} onLogout={onLogout}/></div>
    </SheetContent></Sheet>
    <Button variant="outline" size="icon" className="fixed left-3 top-3 z-40 rounded-full bg-background/90 shadow-md backdrop-blur lg:hidden" onClick={() => setMenu(true)}><Menu className="size-5"/><span className="sr-only">Open navigation</span></Button>
    <div className="lg:pl-16"><main id="main" tabIndex={-1} className={cn("outline-none", overview ? "h-dvh max-w-none overflow-hidden p-0" : fullHeight ? "h-dvh max-w-none overflow-hidden p-4 pt-16 lg:p-4" : "mx-auto max-w-[1500px] p-4 pt-16 lg:p-6")}><ErrorBoundary title="This page could not be shown" resetKey={pathname}><Suspense key={pathname} fallback={<RouteLoading pathname={pathname}/>}><Outlet/></Suspense></ErrorBoundary></main></div>
    {palette !== undefined && <Suspense fallback={null}><CommandPalette user={user} open={palette} onOpenChange={setPalette}/></Suspense>}
  </div>;
}

function Brand({ rail = false }: { rail?: boolean }) {
  return <div className="flex h-14 shrink-0 items-center gap-2 overflow-hidden px-4"><img src="/jobdock-mark.svg" alt="JobDock" className="size-8 shrink-0 dark:hidden"/><img src="/jobdock-mark-dark.svg" alt="" aria-hidden="true" className="hidden size-8 shrink-0 dark:block"/><span className={cn("whitespace-nowrap text-base font-semibold", rail && railText)}>JobDock</span></div>;
}
function ShellNavigation({ user, onSearch, onNavigate, rail = false }: { user: User; onSearch: () => void; onNavigate?: () => void; rail?: boolean }) {
  return <nav aria-label="Main" className="min-h-0 space-y-1 overflow-y-auto overflow-x-hidden px-2">
    <button type="button" onClick={onSearch} aria-label="Search" aria-keyshortcuts="Control+K Meta+K" title={rail ? "Search (Ctrl+K)" : undefined} className={row}><Search className="size-4 shrink-0" aria-hidden/><span className={cn("flex flex-1 items-center justify-between whitespace-nowrap", rail && railText)}>Search<kbd className="rounded border bg-muted px-1.5 font-sans text-[10px]">Ctrl K</kbd></span></button>
    {sectionsFor(user).map(({ to, label, icon: Icon }) => <NavLink key={to} end={to === "/"} onClick={onNavigate} to={to} aria-label={label} title={rail ? label : undefined} className={({ isActive }) => cn(row, isActive && "bg-accent font-medium text-foreground")}><Icon className="size-4 shrink-0" aria-hidden/><span className={cn("whitespace-nowrap", rail && railText)}>{label}</span></NavLink>)}
  </nav>;
}
function AccountMenu({ user, onLogout, rail = false }: { user: User; onLogout: () => void; rail?: boolean }) {
  const { setTheme } = useTheme();
  return <DropdownMenu><DropdownMenuTrigger asChild><button type="button" aria-label={`${user.username} account menu`} title={rail ? user.username : undefined} className={row}><UserRound className="size-4 shrink-0" aria-hidden/><span className={cn("flex min-w-0 flex-1 items-center justify-between gap-2", rail && railText)}><span className="truncate">{user.username}</span><ChevronDown className="size-4 shrink-0" aria-hidden/></span></button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-48">
      <DropdownMenuItem onClick={() => setTheme("system")}><Monitor className="size-4"/>System theme</DropdownMenuItem><DropdownMenuItem onClick={() => setTheme("light")}><Sun className="size-4"/>Light theme</DropdownMenuItem><DropdownMenuItem onClick={() => setTheme("dark")}><Moon className="size-4"/>Dark theme</DropdownMenuItem>
      <Separator/><DropdownMenuItem onClick={onLogout}><LogOut className="size-4"/>Sign out</DropdownMenuItem>
    </DropdownMenuContent></DropdownMenu>;
}
