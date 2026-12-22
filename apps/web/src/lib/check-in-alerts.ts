import { useEffect, useRef } from "react";

export type AlertItem = { id: string; title: string; body: string; url: string; read_at: string | null };

/**
 * Makes a new check-in impossible to miss while the app is open, with or without web push:
 *  - a toast on screen,
 *  - an operating-system notification when the tab is in the background and notifications are allowed,
 *  - an instant refresh when the service worker receives a push.
 * The first load only records what already exists, so opening the app never replays old alerts.
 */
export function useCheckInAlerts(items: AlertItem[] | undefined, opts: { refetch(): void; onNew(a: AlertItem): void }) {
  const seen = useRef<Set<string> | null>(null);
  const { refetch, onNew } = opts;

  useEffect(() => {
    if (!items) return;
    if (seen.current === null) { seen.current = new Set(items.map((i) => i.id)); return; }
    const fresh = items.filter((i) => !seen.current!.has(i.id) && !i.read_at);
    items.forEach((i) => seen.current!.add(i.id));
    fresh.slice(0, 3).forEach((a) => {
      onNew(a);
      if (document.hidden && "Notification" in window && Notification.permission === "granted") void showOs(a);
    });
  }, [items, onNew]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMsg = (e: MessageEvent) => { if (e.data?.type === "push-received") refetch(); };
    navigator.serviceWorker.addEventListener("message", onMsg);
    return () => navigator.serviceWorker.removeEventListener("message", onMsg);
  }, [refetch]);
}

async function showOs(a: AlertItem) {
  try {
    const reg = await navigator.serviceWorker?.ready;
    await reg?.showNotification(a.title, { body: a.body, icon: "/pwa-192x192.png", badge: "/pwa-monochrome-512x512.png", tag: `check-in-${a.id}`, data: { url: a.url } });
  } catch { /* the toast still showed */ }
}
