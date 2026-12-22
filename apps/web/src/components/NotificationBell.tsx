import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff, BellRing, CheckCheck, ClipboardCheck, Settings2 } from "lucide-react";
import { useAuth } from "../features/auth/AuthContext";
import { useCheckInAlerts } from "../lib/check-in-alerts";
import { currentSubscription, enablePush, pushSupported } from "../lib/push";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, get } from "../lib/api";
import { cn, dayBucket, timeAgo } from "../lib/utils";
import { Popover, PopoverContent, PopoverTrigger, useToast } from "./ui";

type Item = { id: string; kind: string; title: string; body: string; url: string; read_at: string | null; created_at: string };
type Feed = { items: Item[]; unread: number };
type Tab = "all" | "unread";

const DAYS = ["Today", "Yesterday", "Earlier"] as const;

/**
 * Bell with an unread count and a panel of recent check-in alerts, grouped by day.
 * New check-ins reach admins, sub brand admins and managers here (and as push when enabled);
 * read state is stored on the server, so it follows the user across devices.
 */
export function NotificationBell() {
  const qc = useQueryClient(); const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("all");
  const feed = useQuery({
    queryKey: ["notifications"], queryFn: () => get<Feed>("/notifications"),
    refetchInterval: 15_000, refetchOnWindowFocus: true, retry: false,
  });
  const read = useMutation({
    mutationFn: (body: { ids?: string[]; all?: boolean }) => api.post("/notifications/read", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const items = feed.data?.items ?? [];
  const unread = feed.data?.unread ?? 0;

  // New check-in while the app is open: toast now, OS notification if the tab is in the background.
  const toast = useToast();
  const { refetch } = feed;
  useCheckInAlerts(feed.data?.items, { refetch: () => void refetch(), onNew: (a) => toast.success(`${a.title}. ${a.body}`) });

  // Nudge people who get check-in alerts to turn on device alerts (only if this device isn't set up yet).
  const { user } = useAuth();
  const getsAlerts = !!user && ["admin", "sub_brand_admin", "manager"].includes(user.role);
  const sub = useQuery({ queryKey: ["push-subscription"], enabled: open && getsAlerts && pushSupported(), queryFn: async () => !!(await currentSubscription()) });
  const [enabling, setEnabling] = useState(false);
  const denied = typeof Notification !== "undefined" && Notification.permission === "denied";
  const turnOn = async () => {
    setEnabling(true);
    try {
      const r = await enablePush();
      if (r === "granted") toast.success("Alerts are on for this device"); else if (r === "denied") toast.error("Notifications are blocked in your browser settings."); else toast.error("Device alerts aren't available on this server yet. The bell still updates.");
      await qc.invalidateQueries({ queryKey: ["push-subscription"] });
    } catch (e) { toast.error((e as Error).message || "Couldn't turn on alerts"); } finally { setEnabling(false); }
  };

  // Show the count on the installed app's icon and in the tab title.
  useEffect(() => {
    const n = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    (unread > 0 ? n.setAppBadge?.(unread) : n.clearAppBadge?.())?.catch(() => undefined);
    const base = document.title.replace(/^\(\d+\)\s/, "");
    document.title = unread > 0 ? `(${unread}) ${base}` : base;
  }, [unread]);

  const shown = tab === "unread" ? items.filter((n) => !n.read_at) : items;
  const sections = useMemo(
    () => DAYS.map((day) => ({ day, rows: shown.filter((n) => dayBucket(n.created_at) === day) })).filter((s) => s.rows.length),
    [shown],
  );

  const go = (n: Item) => { if (!n.read_at) read.mutate({ ids: [n.id] }); setOpen(false); nav(n.url); };
  const goTo = (to: string) => { setOpen(false); nav(to); };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
          className="relative grid size-11 place-items-center rounded-full text-ink transition-colors hover:bg-ground data-[state=open]:bg-ground">
          {unread > 0 ? <BellRing className="size-5" aria-hidden /> : <Bell className="size-5" aria-hidden />}
          {unread > 0 && <span className="absolute right-1.5 top-1.5 grid min-w-5 place-items-center rounded-full bg-brand px-1 text-[length:var(--fs-micro)] font-bold text-white tabular-nums ring-2 ring-card">{unread > 9 ? "9+" : unread}</span>}
        </button>
      </PopoverTrigger>

      <PopoverContent align="end" sideOffset={8} className="w-[min(25rem,calc(100vw-2rem))] overflow-hidden shadow-xl">
        <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-4">
          <div>
            <h2 className="text-base">Notifications</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">{unread ? `${unread} unread` : "You're all caught up"}</p>
          </div>
          <button type="button" disabled={!unread || read.isPending} onClick={() => read.mutate({ all: true })}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-ctl px-2.5 text-sm font-medium text-brand transition-colors hover:bg-tint disabled:pointer-events-none disabled:opacity-40">
            <CheckCheck className="size-4" aria-hidden />Mark all read
          </button>
        </div>

        <div role="tablist" aria-label="Filter notifications" className="flex gap-1 border-b border-line px-3">
          {(["all", "unread"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={cn("-mb-px min-h-10 border-b-2 px-3 text-sm font-medium capitalize transition-colors",
                tab === t ? "border-brand text-ink" : "border-transparent text-muted-foreground hover:text-ink")}>
              {t}{t === "unread" && unread > 0 && <span className="ml-1.5 rounded-full bg-tint px-1.5 py-0.5 text-xs font-semibold text-deep tabular-nums">{unread}</span>}
            </button>
          ))}
        </div>

        <div className="max-h-[min(26rem,60dvh)] overflow-y-auto" aria-live="polite">
          {feed.isLoading && (
            <ul aria-label="Loading notifications" className="divide-y divide-line">
              {[0, 1, 2].map((i) => (
                <li key={i} className="flex gap-3 px-4 py-3.5" aria-hidden>
                  <span className="size-9 shrink-0 animate-pulse rounded-full bg-ground" />
                  <span className="flex-1 space-y-2"><span className="block h-3.5 w-3/5 animate-pulse rounded bg-ground" /><span className="block h-3 w-4/5 animate-pulse rounded bg-ground" /></span>
                </li>
              ))}
            </ul>
          )}

          {feed.isError && <p className="px-4 py-10 text-center text-sm text-muted-foreground">Couldn't load notifications. We'll keep trying.</p>}

          {feed.data && sections.length === 0 && (
            <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-ground text-muted-foreground"><BellOff className="size-5" aria-hidden /></span>
              <p className="text-sm font-semibold">{tab === "unread" ? "Nothing unread" : "No notifications yet"}</p>
              <p className="max-w-64 text-xs text-muted-foreground">{tab === "unread" ? "You've seen every check-in alert." : "New check-ins for your team will appear here."}</p>
            </div>
          )}

          {sections.map(({ day, rows }) => (
            <section key={day} aria-label={day}>
              <h3 className="sticky top-0 z-10 bg-card/95 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground backdrop-blur">{day}</h3>
              <ul className="divide-y divide-line border-y border-line first:border-t-0 last:border-b-0">
                {rows.map((n) => (
                  <li key={n.id}>
                    <button type="button" onClick={() => go(n)}
                      className={cn("flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-ground focus-visible:bg-ground focus-visible:outline-none", !n.read_at && "bg-tint/40")}>
                      <span className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-full", n.read_at ? "bg-ground text-muted-foreground" : "bg-tint text-deep")}>
                        <ClipboardCheck className="size-4.5" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-3">
                          <span className={cn("truncate text-sm", n.read_at ? "font-medium" : "font-semibold")}>{n.title}</span>
                          <time dateTime={n.created_at} className="shrink-0 text-xs text-muted-foreground">{timeAgo(n.created_at)}</time>
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-sm text-muted-foreground">{n.body}</span>
                      </span>
                      {!n.read_at && <span className="mt-2 size-2 shrink-0 rounded-full bg-brand" role="img" aria-label="Unread" />}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        {getsAlerts && pushSupported() && sub.data === false && (
          <div className="flex items-center gap-3 border-t border-line bg-tint px-4 py-3">
            <BellRing className="size-5 shrink-0 text-brand" aria-hidden />
            <p className="min-w-0 flex-1 text-sm text-deep">{denied ? "Alerts are blocked in your browser settings." : "Get an alert on this device the moment a visitor checks in."}</p>
            {!denied && <button type="button" onClick={() => void turnOn()} disabled={enabling} className="btn btn-primary btn-sm shrink-0">{enabling ? "Turning on…" : "Turn on"}</button>}
          </div>
        )}
        <div className="flex items-center justify-between border-t border-line bg-ground px-4 py-2.5">
          <button type="button" onClick={() => goTo("/check-ins")} className="min-h-9 text-sm font-medium text-brand hover:underline">View all check-ins</button>
          <button type="button" onClick={() => goTo("/profile")} className="inline-flex min-h-9 items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-ink">
            <Settings2 className="size-4" aria-hidden />Alert settings
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
