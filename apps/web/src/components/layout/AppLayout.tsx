import { useQuery } from "@tanstack/react-query";
import type { LucideIcon } from "lucide-react";
import { BookOpen, Building2, CalendarDays, ChevronDown, ClipboardList, Download, LayoutDashboard, LogOut, Menu, Palette, PanelLeftClose, PanelLeftOpen, Plus, ScrollText, Search, Settings2, Share, ShieldCheck, Smartphone, UserCircle, Layers, Users, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../features/auth/AuthContext";
import { get } from "../../lib/api";
import { type BeforeInstallPromptEvent, isIos, isStandalone } from "../../lib/pwa";
import { ROLE_LABEL, atLeast } from "../../lib/roles";
import { cn, initials } from "../../lib/utils";
import type { Brand, Role } from "../../types/api";
import { Button, Popover, PopoverContent, PopoverTrigger, ThemeToggle } from "../ui";
import { CommandPalette } from "./CommandPalette";
import { NotificationBell } from "../NotificationBell";
import { Logo } from "./Logo";
import { TOUR_EVENT, TOUR_PENDING_KEY, Tour } from "../Tour";

type NavItem = { to: string; label: string; icon: LucideIcon; min: Role; /** Visible to exactly these roles (still subject to `min`). */ only?: Role[] };
// `min` = lowest role that sees the entry; higher roles see it too. Empty groups are hidden.
const GROUPS: { id: string; label: string; items: NavItem[] }[] = [
  { id: "workspace", label: "Workspace", items: [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, min: "manager" },
    { to: "/check-ins", label: "Check-ins", icon: ClipboardList, min: "manager" },
    { to: "/events", label: "Events", icon: CalendarDays, min: "manager" },
  ] },
  { id: "manage", label: "Manage", items: [
    { to: "/brands", label: "Brands", icon: Building2, min: "super_admin" },
    { to: "/brand-settings", label: "Brand settings", icon: Palette, min: "admin", only: ["admin"] },
    { to: "/sub-brand-settings", label: "Sub-brand settings", icon: Settings2, min: "sub_brand_admin", only: ["sub_brand_admin"] },
    { to: "/sub-brands", label: "Sub-brands", icon: Layers, min: "admin" },
    { to: "/team", label: "Team", icon: Users, min: "sub_brand_admin" },
  ] },
  { id: "insights", label: "Insights", items: [
    { to: "/audit", label: "Audit logs", icon: ScrollText, min: "admin" },
  ] },
  { id: "help", label: "Help", items: [
    { to: "/guide", label: "Guide", icon: BookOpen, min: "manager" },
  ] },
];

const COLLAPSE_KEY = "sidebar-collapsed";
const CLOSED_KEY = "sidebar-closed-groups";

const readClosed = (): string[] => { try { return JSON.parse(localStorage.getItem(CLOSED_KEY) ?? "[]"); } catch { return []; } };

/** Captures the browser's install prompt so the sidebar can offer "Install app" any time. */
function useInstall() {
  const [evt, setEvt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(() => isStandalone());
  useEffect(() => {
    const onBip = (e: Event) => setEvt(e as BeforeInstallPromptEvent);
    const onDone = () => { setInstalled(true); setEvt(null); };
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onDone);
    return () => { window.removeEventListener("beforeinstallprompt", onBip); window.removeEventListener("appinstalled", onDone); };
  }, []);
  const ios = isIos();
  return { available: !installed && (!!evt || ios), ios, install: async () => { if (!evt) return; await evt.prompt(); await evt.userChoice; setEvt(null); } };
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "1");
  const [closed, setClosed] = useState<string[]>(readClosed);
  const [searchOpen, setSearchOpen] = useState(false);
  // The guided tour opens once after each sign-in, and again on request (Guide page).
  const [tourOpen, setTourOpen] = useState(() => { try { return sessionStorage.getItem(TOUR_PENDING_KEY) === "1"; } catch { return false; } });
  useEffect(() => {
    const start = () => setTourOpen(true);
    window.addEventListener(TOUR_EVENT, start);
    return () => window.removeEventListener(TOUR_EVENT, start);
  }, []);
  const app = useInstall();
  // One visible brand (everyone below super admin, or a single-brand platform) brands the whole shell.
  const brands = useQuery({ queryKey: ["brands"], enabled: !!user, staleTime: 5 * 60_000, queryFn: () => get<Brand[]>("/brands") });
  const brand = brands.data?.length === 1 ? brands.data[0] : null;

  const groups = GROUPS
    .map((g) => ({
      ...g,
      items: g.items.filter((n) => atLeast(user, n.min) && (!n.only || (!!user && n.only.includes(user.role))))
        .map((n) => (n.to === "/check-ins" && user?.role === "manager" ? { ...n, label: "My check-ins" } : n)),
    }))
    .filter((g) => g.items.length > 0);

  const toggleCollapsed = () => setCollapsed((c) => { localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1"); return !c; });
  const toggleGroup = (id: string) => setClosed((c) => {
    const next = c.includes(id) ? c.filter((x) => x !== id) : [...c, id];
    localStorage.setItem(CLOSED_KEY, JSON.stringify(next));
    return next;
  });

  // Mobile drawer: Escape closes, page behind does not scroll, route change closes.
  useEffect(() => { setOpen(false); }, [loc.pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open]);

  // Cmd/Ctrl+K toggles global search from anywhere (even inside a field); "/" opens it outside text fields.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((o) => !o);
        return;
      }
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || t?.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      setSearchOpen(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const pages = groups.flatMap((g) => g.items.map(({ to, label, icon }) => ({ to, label, icon })));
  const shortcut = typeof navigator !== "undefined" && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent) ? "⌘K" : "Ctrl K";

  /** Phone tab bar: the two daily destinations, a raised "new check-in" action, one role-specific page and the menu. */
  const BottomBar = () => {
    const byPath = (p: string) => groups.flatMap((g) => g.items).find((n) => n.to === p);
    const tab = (n: { to: string; label: string; icon: LucideIcon } | undefined) => n && (
      <NavLink key={n.to} to={n.to} className={({ isActive }) => cn("flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl text-xs font-medium transition-colors", isActive ? "text-brand" : "text-muted-foreground")}>
        {({ isActive }) => (<><span className={cn("grid h-8 w-14 place-items-center rounded-full transition-colors", isActive && "bg-tint")}><n.icon className="size-5" strokeWidth={isActive ? 2.25 : 2} aria-hidden /></span>{n.label}</>)}
      </NavLink>
    );
    const fourth = byPath("/team") ?? { to: "/profile", label: "Profile", icon: UserCircle };
    return (
      <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5 items-end px-2 pt-1">
          {tab(byPath("/dashboard"))}
          {tab(byPath("/check-ins"))}
          <Link to="/check-ins/new" aria-label="New check-in" className="flex flex-col items-center gap-1 pb-1 text-xs font-medium text-muted-foreground">
            <span className="-mt-5 grid size-14 place-items-center rounded-full bg-brand text-white shadow-lg ring-4 ring-card transition-transform active:scale-95"><Plus className="size-6" strokeWidth={2.5} aria-hidden /></span>New
          </Link>
          {tab(fourth)}
          <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" className="flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground">
            <span className="grid h-8 w-14 place-items-center"><Menu className="size-5" aria-hidden /></span>More
          </button>
        </div>
      </nav>
    );
  };

  /** `rail` = icon-only desktop state. The drawer is always full width. */
  const renderSidebar = (rail: boolean, mobile = false) => (
    <div className="flex h-full flex-col bg-card text-ink">
      <div className={cn("flex h-16 shrink-0 items-center", rail ? "justify-center" : "justify-between pl-4 pr-3")}>
        <Link to="/dashboard" aria-label={`${brand?.name ?? "SSA India"}, dashboard`}><Logo compact={rail} brand={brand} /></Link>
        {!rail && !mobile && (
          <button onClick={toggleCollapsed} aria-label="Collapse sidebar" aria-expanded
            className="btn btn-ghost btn-icon hidden lg:inline-flex">
            <PanelLeftClose className="size-5" aria-hidden />
          </button>
        )}
        {mobile && <button onClick={() => setOpen(false)} aria-label="Close menu" className="btn btn-ghost btn-icon"><X className="size-5" aria-hidden /></button>}
      </div>
      {mobile && (
        <div className="mx-3 mb-2 flex items-center gap-3 rounded-2xl border border-line bg-ground p-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-tint font-display text-sm font-bold text-deep" aria-hidden>{initials(user?.full_name ?? "")}</span>
          <span className="min-w-0 flex-1 leading-tight"><span className="block truncate font-semibold">{user?.full_name}</span><span className="block truncate text-xs text-muted-foreground">{user && ROLE_LABEL[user.role]}</span></span>
          <Link to="/profile" aria-label="Profile" className="btn btn-ghost btn-icon"><UserCircle className="size-5" aria-hidden /></Link>
          <ThemeToggle />
        </div>
      )}

      <nav aria-label="Main" className="flex-1 space-y-4 overflow-y-auto px-3 py-2">
        {rail && (
          <button onClick={toggleCollapsed} aria-label="Expand sidebar" aria-expanded={false}
            className="btn btn-ghost btn-icon mx-auto hidden lg:flex">
            <PanelLeftOpen className="size-5" aria-hidden />
          </button>
        )}
        <Link to="/check-ins/new" data-tour="new-checkin" title={rail ? "New check-in" : undefined} aria-label="New check-in"
          className={cn("btn btn-primary", rail ? "btn-icon mx-auto flex" : "w-full")}>
          {rail ? <Plus className="size-5" aria-hidden /> : "New check-in"}
        </Link>
        {groups.map((g) => {
          const isClosed = !rail && closed.includes(g.id);
          return (
            <div key={g.id}>
              {rail ? <div className="mx-3 mb-2 h-px bg-line" aria-hidden /> : (
                <button type="button" onClick={() => toggleGroup(g.id)} aria-expanded={!isClosed} aria-controls={`grp-${g.id}`}
                  className="mb-1 flex min-h-9 w-full items-center justify-between rounded-full px-3 text-xs font-semibold tracking-wider text-muted-foreground uppercase transition-colors hover:text-ink">
                  {g.label}<ChevronDown className={cn("size-4 transition-transform duration-200", isClosed && "-rotate-90")} aria-hidden />
                </button>
              )}
              {!isClosed && (
                <ul id={`grp-${g.id}`} className="space-y-1">
                  {g.items.map(({ to, label, icon: Icon }) => (
                    <li key={to}>
                      <NavLink to={to} data-tour={`nav-${to}`} title={rail ? label : undefined} aria-label={rail ? label : undefined}
                        className={({ isActive }) => cn("flex min-h-11 items-center rounded-full border text-sm font-medium transition-colors",
                          rail ? "justify-center" : "gap-3 px-3",
                          isActive ? "border-brand bg-tint font-semibold text-deep" : "border-transparent text-muted-foreground hover:bg-ground hover:text-ink")}>
                        {({ isActive }) => (<>
                          <Icon className={cn("size-5 shrink-0", isActive && "text-brand")} strokeWidth={isActive ? 2.25 : 2} aria-hidden />
                          {!rail && <span className="flex-1 truncate">{label}</span>}
                          {!rail && isActive && <span className="size-2 rounded-full bg-brand" aria-hidden />}
                        </>)}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </nav>

      <div className="shrink-0 space-y-2 border-t border-line p-3">
        {app.available && !rail && (
          <div className="space-y-3 rounded-2xl border border-line bg-ground p-3">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-tint text-brand"><Smartphone className="size-5" aria-hidden /></span>
              <div className="min-w-0 text-sm leading-snug">
                <p className="font-semibold">Get the app</p>
                <p className="text-xs text-muted-foreground">{app.ios ? "Tap Share, then Add to Home Screen." : "Opens from your home screen, works offline."}</p>
              </div>
            </div>
            {app.ios ? (
              <p className="flex items-center justify-center gap-2 rounded-xl border border-line bg-card py-2 text-xs font-medium text-muted-foreground"><Share className="size-4" aria-hidden />Share, Add to Home Screen</p>
            ) : (
              <Button variant="outline" size="sm" className="w-full" onClick={() => void app.install()}><Download className="size-4" aria-hidden />Install app</Button>
            )}
          </div>
        )}
        <button onClick={logout} title={rail ? "Sign out" : undefined} aria-label="Sign out"
          className={cn("btn btn-secondary", rail ? "btn-icon mx-auto flex" : "w-full")}>
          <LogOut className="size-5 shrink-0" aria-hidden />{!rail && "Sign out"}
        </button>
      </div>
    </div>
  );

  return (
    <div className={cn("min-h-dvh lg:grid lg:transition-[grid-template-columns] lg:duration-300 lg:ease-[cubic-bezier(0.22,1,0.36,1)]",
      collapsed ? "lg:grid-cols-[5rem_1fr]" : "lg:grid-cols-[17rem_1fr]")}>
      <a href="#content" className="sr-only z-50 rounded-full bg-ink px-4 py-2 text-sm text-ground focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      <aside data-tour="sidebar" className="sticky top-0 hidden h-screen overflow-hidden border-r border-line lg:block">{renderSidebar(collapsed)}</aside>
      {open && (
        <div className="fixed inset-0 z-40 flex justify-end lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-ink/50" aria-label="Close menu" onClick={() => setOpen(false)} />
          <aside className="relative h-full w-80 max-w-[88vw] shadow-xl">{renderSidebar(false, true)}</aside>
        </div>
      )}
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-card px-(--page-pad)">
          <Link to="/dashboard" aria-label={`${brand?.name ?? "SSA India"}, dashboard`} className="shrink-0 lg:hidden"><Logo brand={brand} /></Link>

          <button type="button" data-tour="search" onClick={() => setSearchOpen(true)} aria-label="Search" aria-keyshortcuts="Control+K Meta+K"
            className="group hidden min-h-11 min-w-0 max-w-xl flex-1 items-center gap-3 lg:flex rounded-full border border-line bg-ground px-4 text-left shadow-xs transition-all duration-150 hover:border-field focus-visible:border-brand focus-visible:ring-4 focus-visible:ring-brand/12 focus-visible:outline-none">
            <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1 truncate text-muted-foreground/80">Search check-ins, people, sub-brands…</span>
            <kbd className="hidden shrink-0 rounded-md border border-line bg-card px-1.5 py-0.5 font-sans text-xs text-muted-foreground sm:block" aria-hidden>{shortcut}</kbd>
          </button>

          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={() => setSearchOpen(true)} aria-label="Search" className="btn btn-ghost btn-icon lg:hidden"><Search className="size-5" aria-hidden /></button>
            <span className="hidden min-h-11 items-center gap-2 rounded-full border border-line bg-card px-4 text-sm font-medium lg:inline-flex">
              <ShieldCheck className="size-4.5 text-brand" aria-hidden />{user && ROLE_LABEL[user.role]}
            </span>
            <span className="hidden lg:inline-flex"><ThemeToggle /></span>
            <NotificationBell />
            <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} className="btn btn-ghost btn-icon lg:hidden"><Menu className="size-5" aria-hidden /></button>
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" data-tour="account" aria-label="Account menu"
                  className="hidden min-h-11 items-center gap-2 rounded-full pl-1 pr-3 transition-colors hover:bg-ground data-[state=open]:bg-ground lg:inline-flex">
                  <span className="grid size-9 place-items-center rounded-full bg-tint font-display text-sm font-bold text-deep">{initials(user?.full_name ?? "")}</span>
                  <span className="hidden max-w-32 truncate text-sm font-medium sm:block">{user?.full_name.split(" ")[0]}</span>
                  <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" sideOffset={8} className="w-64 shadow-xl">
                <div className="border-b border-line p-4">
                  <p className="truncate font-semibold">{user?.full_name}</p>
                  <p className="truncate text-sm text-muted-foreground">{user?.email}</p>
                </div>
                <div className="p-2">
                  <Link to="/profile" className="btn btn-ghost btn-menu"><UserCircle className="size-5 text-muted-foreground" aria-hidden />Profile</Link>
                  <button onClick={logout} className="btn btn-ghost btn-menu hover:bg-tint hover:text-deep"><LogOut className="size-5 text-muted-foreground" aria-hidden />Sign out</button>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </header>
        <BottomBar />
        <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} pages={pages} />
        {user && <Tour user={user} open={tourOpen} onClose={() => setTourOpen(false)} />}
        <main id="content" className="w-full min-w-0 px-(--page-pad) py-6 max-lg:pb-[calc(6rem+env(safe-area-inset-bottom))] md:py-(--page-pad)"><div className="page-stack"><Outlet /></div></main>
      </div>
    </div>
  );
}
