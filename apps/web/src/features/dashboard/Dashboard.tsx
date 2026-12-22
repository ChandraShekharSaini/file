import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Card, CardHeader, Combobox, EmptyState, Skeleton } from "../../components/ui";
import { get } from "../../lib/api";
import { storeNames, toOptions } from "../../lib/lead-options";
import { atLeast } from "../../lib/roles";
import { cn, initials, isoDay } from "../../lib/utils";
import type { AdminSubBrand, CountBy, Dashboard as DashboardData, Role } from "../../types/api";
import { useAuth } from "../auth/AuthContext";
import { DailyBars, ShareBar, seriesColor } from "./charts";

const RANGES = [7, 30, 90] as const;
const SCOPE_NOTE: Record<Role, string> = {
  super_admin: "Every brand, one view.",
  admin: "The brands you manage.",
  sub_brand_admin: "The sub-brands you own.",
  manager: "Check-ins assigned to you.",
};
type Tab = "brand" | "sub_brand" | "manager";

const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };

function ago(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d < 7 ? `${d} d ago` : new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function Metric({ label, value, hint, loading, dark }: { label: string; value: React.ReactNode; hint?: string; loading: boolean; dark?: boolean }) {
  return (
    <div className={cn("flex flex-col justify-between gap-6 p-5 sm:p-6", dark && "bg-sidebar text-sidebar-foreground")}>
      <p className={cn("flex items-center gap-2 text-sm font-medium", dark ? "text-sidebar-foreground/75" : "text-muted-foreground")}>
        {dark && <span className="dash-live size-2 rounded-full bg-primary" aria-hidden />}{label}
      </p>
      <div>
        {loading ? <div className="h-12 w-24 animate-pulse rounded bg-ground" />
          : <p className="tabular text-5xl font-semibold leading-none tracking-tight">{value}</p>}
        <p className={cn("mt-2 min-h-5 text-xs", dark ? "text-sidebar-foreground/65" : "text-muted-foreground")}>{hint}</p>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const [days, setDays] = useState<number>(30);
  const [tab, setTab] = useState<Tab>("sub_brand");
  const [store, setStore] = useState("");
  const canPickStore = atLeast(user, "sub_brand_admin");
  const subBrands = useQuery({ queryKey: ["sub-brands", "filter"], enabled: canPickStore, queryFn: () => get<AdminSubBrand[]>("/sub-brands") });

  const to = new Date(); const from = new Date(); from.setDate(to.getDate() - (days - 1));
  const q = useQuery({
    queryKey: ["dashboard", days, isoDay(to), store],
    queryFn: () => get<DashboardData>("/dashboard/summary", { date_from: isoDay(from), date_to: isoDay(to), ...(store && { store }) }),
    placeholderData: (p) => p,
  });
  const d = q.data;

  const tabs: { id: Tab; label: string; rows?: CountBy[] }[] = [
    { id: "brand", label: "Brand", rows: d?.by_brand },
    { id: "sub_brand", label: "Sub-brand", rows: d?.by_sub_brand },
    ...(atLeast(user, "sub_brand_admin") ? [{ id: "manager" as const, label: "Manager", rows: d?.by_manager }] : []),
  ];
  const active = tabs.find((t) => t.id === tab) ?? tabs[0]!;
  const color = useMemo(() => seriesColor((active.rows ?? []).map((r) => r.name)), [active.rows]);
  const subColor = useMemo(() => seriesColor((d?.by_sub_brand ?? []).map((r) => r.name)), [d?.by_sub_brand]);

  const avg = d ? d.range_leads / days : 0;
  const busiest = d?.daily.reduce((m, x) => (x.count > m.count ? x : m), { date: "", count: 0 });
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1>{greeting()}, {user?.full_name.split(" ")[0]}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{today} · {SCOPE_NOTE[user?.role ?? "super_admin"]}{user?.store ? ` ${user.store} store.` : store ? ` ${store} store.` : ""}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
        {canPickStore && <div className="w-44"><Combobox ariaLabel="Store" size="default" value={store} onChange={setStore} allLabel="All stores" options={toOptions(storeNames(subBrands.data ?? []))} /></div>}
        <div data-tour="dash-range" className="grid grid-flow-col gap-1 rounded-full border border-line bg-ground p-1" role="group" aria-label="Date range">
          {RANGES.map((n) => (
            <button key={n} onClick={() => setDays(n)} aria-pressed={days === n}
              className={cn("min-h-9 rounded-ctl px-4 text-sm font-medium transition-colors",
                days === n ? "bg-card font-semibold text-deep shadow-sm" : "text-muted-foreground hover:text-ink")}>{n} days</button>
          ))}
        </div>
        </div>
      </div>

      {q.isError ? (
        <Card><EmptyState title="Couldn't load the dashboard" text={(q.error as Error).message} action={<Button onClick={() => q.refetch()}>Retry</Button>} /></Card>
      ) : (
        <>
          <section aria-label="Totals" className="grid grid-cols-2 overflow-hidden rounded-xl border bg-card lg:grid-cols-4 [&>*]:border-b [&>*]:border-r [&>*:nth-child(2n)]:border-r-0 lg:[&>*]:border-b-0 lg:[&>*:nth-child(2n)]:border-r lg:[&>*:last-child]:border-r-0">
            <Metric dark loading={!d} label="Today" value={d?.leads_today} hint="Checked in since midnight" />
            <Metric loading={!d} label="This week" value={d?.leads_this_week} hint="Monday to now" />
            <Metric loading={!d} label="This month" value={d?.leads_this_month} hint={d ? `${d.range_leads} in the last ${days} days` : undefined} />
            <Metric loading={!d} label="Daily average" value={avg.toFixed(1)}
              hint={busiest && busiest.count > 0 ? `Busiest ${new Date(busiest.date + "T00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" })} · ${busiest.count}` : "No visits yet"} />
          </section>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="min-w-0 space-y-6">
              <Card>
                <CardHeader title="Check-ins per day" description={d ? `${d.range_leads} visitors in ${days} days` : undefined} />
                <div className="p-5">{d ? <DailyBars data={d.daily} /> : <Skeleton className="h-56 w-full" />}</div>
              </Card>

              <Card>
                <CardHeader title="Where visitors went" action={
                  <div className="grid grid-flow-col gap-1 rounded-full border border-line bg-ground p-1" role="tablist">
                    {tabs.map((t) => (
                      <button key={t.id} role="tab" aria-selected={active.id === t.id} onClick={() => setTab(t.id)}
                        className={cn("rounded-full px-3 py-1 text-sm font-medium transition-colors",
                          active.id === t.id ? "bg-card font-semibold text-deep shadow-sm" : "text-muted-foreground hover:text-ink")}>{t.label}</button>
                    ))}
                  </div>} />
                {d ? <ShareBar rows={active.rows ?? []} color={color} /> : <div className="p-5"><Skeleton className="h-32" /></div>}
              </Card>
            </div>

            <Card className="self-start">
              <CardHeader title="Latest check-ins" action={
                <Link to={store ? `/check-ins?store=${store}` : "/check-ins"} className="btn btn-secondary btn-sm">View all</Link>} />
              {!d ? <div className="p-5"><Skeleton className="h-48" /></div> : d.recent.length === 0 ? <EmptyState title="No check-ins yet" text="New visitors appear here as they sign in." /> : (
                <ul className="divide-y">
                  {d.recent.slice(0, 8).map((l) => (
                    <li key={l.id} className="flex items-center gap-3 px-5 py-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-tint font-display text-xs font-bold text-deep" aria-hidden>{initials(l.full_name)}</span>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 text-sm font-medium"><span className="truncate">{l.full_name}</span>{!!l.repeat_count && <span className="shrink-0 rounded-full bg-amber/25 px-2 py-0.5 text-xs font-semibold text-warning">Repeat</span>}</p>
                        <p className="flex items-center gap-2 truncate text-xs text-muted-foreground">
                          <i className="size-2 shrink-0 rounded-sm" style={{ background: subColor(l.sub_brand.name) }} />{l.sub_brand.name} · {l.assigned_manager.full_name}
                        </p>
                      </div>
                      <time className="shrink-0 text-xs text-muted-foreground" dateTime={l.created_at}>{ago(l.created_at)}</time>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
