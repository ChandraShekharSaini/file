/** PWA helpers: installability, display mode, and local notifications. */

const INSTALL_DISMISS_KEY = "pwa-install-dismissed-at";
const NOTIFY_PREF_KEY = "pwa-notifications-enabled";
const DISMISS_DAYS = 14;

export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    // iOS Safari
    ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

export function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function canUseNotifications(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function notificationPermission(): NotificationPermission | "unsupported" {
  if (!canUseNotifications()) return "unsupported";
  return Notification.permission;
}

export function notificationsPreferred(): boolean {
  try {
    return localStorage.getItem(NOTIFY_PREF_KEY) === "1";
  } catch {
    return false;
  }
}

export function setNotificationsPreferred(on: boolean): void {
  try {
    localStorage.setItem(NOTIFY_PREF_KEY, on ? "1" : "0");
  } catch { /* storage unavailable */ }
}

export function installDismissedRecently(): boolean {
  try {
    const raw = localStorage.getItem(INSTALL_DISMISS_KEY);
    if (!raw) return false;
    const at = Number(raw);
    if (!Number.isFinite(at)) return false;
    return Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

export function dismissInstallPrompt(): void {
  try {
    localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()));
  } catch { /* storage unavailable */ }
}

export async function requestNotificationPermission(): Promise<NotificationPermission | "unsupported"> {
  if (!canUseNotifications()) return "unsupported";
  if (Notification.permission === "granted") {
    setNotificationsPreferred(true);
    return "granted";
  }
  if (Notification.permission === "denied") return "denied";
  const result = await Notification.requestPermission();
  setNotificationsPreferred(result === "granted");
  return result;
}

export async function showAppNotification(
  title: string,
  options?: NotificationOptions & { url?: string },
): Promise<boolean> {
  if (!canUseNotifications() || Notification.permission !== "granted") return false;
  if (!notificationsPreferred()) return false;

  const { url, ...rest } = options ?? {};
  const payload: NotificationOptions = {
    icon: "/pwa-192x192.png",
    badge: "/pwa-monochrome-512x512.png",
    lang: "en",
    ...rest,
    data: { ...(typeof rest.data === "object" && rest.data ? rest.data : {}), url: url ?? "/" },
  };

  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg?.showNotification) {
      await reg.showNotification(title, payload);
      return true;
    }
  } catch { /* fall through to page Notification */ }

  try {
    const n = new Notification(title, payload);
    if (url) n.onclick = () => { window.focus(); window.location.assign(url); n.close(); };
    return true;
  } catch {
    return false;
  }
}
