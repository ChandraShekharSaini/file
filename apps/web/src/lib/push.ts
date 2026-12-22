import { api, get } from "./api";

/** Web push helpers: subscribe this browser to check-in alerts for the signed-in user. */
export type PushConfig = { enabled: boolean; public_key: string | null };

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const toKey = (b64: string) => {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export const getPushConfig = () => get<PushConfig>("/notifications/push/config");

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

/** Asks for permission, subscribes this device and registers it with the API. Returns "granted" | "denied" | "unavailable". */
export async function enablePush(): Promise<"granted" | "denied" | "unavailable"> {
  if (!pushSupported()) return "unavailable";
  const cfg = await getPushConfig();
  if (!cfg.enabled || !cfg.public_key) return "unavailable";
  const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (perm !== "granted") return "denied";
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(cfg.public_key) }));
  const json = sub.toJSON();
  await api.post("/notifications/push/subscribe", { endpoint: json.endpoint, keys: json.keys });
  return "granted";
}

export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await api.post("/notifications/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => undefined);
  await sub.unsubscribe();
}
