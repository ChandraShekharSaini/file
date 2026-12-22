import { Bell, Download, RefreshCw, Share, WifiOff, X } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import {
  dismissInstallPrompt,
  installDismissedRecently,
  isIos,
  isStandalone,
  notificationsPreferred,
  requestNotificationPermission,
  showAppNotification,
  type BeforeInstallPromptEvent,
} from "../lib/pwa";
import { Button } from "./ui";
import { Dialog } from "./ui/dialog";

type Banner = "install" | "ios-install" | "notify" | "update" | "offline" | null;

/**
 * Bottom sheet for: install app, enable notifications, SW update, offline.
 * One banner at a time; update/offline take priority over soft prompts.
 */
export function PwaPrompt() {
  const [offline, setOffline] = useState(!navigator.onLine);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [banner, setBanner] = useState<Banner>(null);
  const [iosHelp, setIosHelp] = useState(false);
  const [installing, setInstalling] = useState(false);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (registration) setInterval(() => void registration.update(), 60 * 60 * 1000);
    },
  });

  const pickSoftPrompt = useCallback(() => {
    if (isStandalone() || installDismissedRecently()) {
      // After install (or dismiss), nudge notifications once if still undecided.
      if (
        "Notification" in window &&
        Notification.permission === "default" &&
        !notificationsPreferred() &&
        !sessionStorage.getItem("pwa-notify-prompted")
      ) {
        setBanner("notify");
      } else {
        setBanner(null);
      }
      return;
    }
    if (deferred) {
      setBanner("install");
      return;
    }
    if (isIos()) {
      setBanner("ios-install");
      return;
    }
    setBanner(null);
  }, [deferred]);

  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  useEffect(() => {
    const onBip = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferred(null);
      setBanner(null);
      void showAppNotification("SSA India Check-ins installed", {
        body: "Open it from your home screen anytime.",
        tag: "pwa-installed",
        url: "/",
      });
    };
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBip);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    if (needRefresh || offline) return;
    // Soft prompts after a short settle so they don't fight the first paint.
    const t = window.setTimeout(pickSoftPrompt, 1800);
    return () => window.clearTimeout(t);
  }, [needRefresh, offline, pickSoftPrompt]);

  useEffect(() => {
    if (!needRefresh) return;
    void showAppNotification("Update available", {
      body: "A new version of Check-ins is ready. Open the app to update.",
      tag: "pwa-update",
      url: "/",
    });
  }, [needRefresh]);

  const active: Banner = needRefresh ? "update" : offline ? "offline" : banner;

  const dismissSoft = () => {
    if (active === "install" || active === "ios-install") dismissInstallPrompt();
    if (active === "notify") {
      try { sessionStorage.setItem("pwa-notify-prompted", "1"); } catch { /* ignore */ }
    }
    setBanner(null);
  };

  const install = async () => {
    if (!deferred) {
      setIosHelp(true);
      return;
    }
    setInstalling(true);
    try {
      await deferred.prompt();
      await deferred.userChoice;
      setDeferred(null);
      setBanner(null);
    } finally {
      setInstalling(false);
    }
  };

  const enableNotify = async () => {
    const result = await requestNotificationPermission();
    try { sessionStorage.setItem("pwa-notify-prompted", "1"); } catch { /* ignore */ }
    setBanner(null);
    if (result === "granted") {
      await showAppNotification("Notifications on", {
        body: "We'll alert you when an app update is ready.",
        tag: "pwa-notify-on",
        url: "/profile",
      });
    }
  };

  return (
    <>
      {active && (
        <div
          className="fixed inset-x-0 bottom-4 z-50 mx-auto w-[min(28rem,calc(100vw-1.5rem))] rounded-xl border bg-popover p-4 text-popover-foreground shadow-lg"
          role="status"
          aria-live="polite"
        >
          {active === "update" && (
            <BannerRow
              icon={<RefreshCw className="size-4 text-primary" />}
              title="Update available"
              body="A newer version of Check-ins is ready."
              primary="Update now"
              onPrimary={() => void updateServiceWorker(true)}
              secondary="Later"
              onSecondary={() => setNeedRefresh(false)}
            />
          )}
          {active === "offline" && (
            <BannerRow
              icon={<WifiOff className="size-4 text-destructive" />}
              title="You're offline"
              body="Changes can't be saved until you reconnect."
            />
          )}
          {active === "install" && (
            <BannerRow
              icon={<Download className="size-4 text-primary" />}
              title="Install Check-ins"
              body="Add SSA India Check-ins to your device for faster access."
              primary="Install"
              onPrimary={() => void install()}
              primaryLoading={installing}
              secondary="Not now"
              onSecondary={dismissSoft}
              onClose={dismissSoft}
            />
          )}
          {active === "ios-install" && (
            <BannerRow
              icon={<Download className="size-4 text-primary" />}
              title="Add to Home Screen"
              body="Install Check-ins for a full-screen app experience on this iPhone or iPad."
              primary="How to install"
              onPrimary={() => setIosHelp(true)}
              secondary="Not now"
              onSecondary={dismissSoft}
              onClose={dismissSoft}
            />
          )}
          {active === "notify" && (
            <BannerRow
              icon={<Bell className="size-4 text-primary" />}
              title="Stay updated"
              body="Get a heads-up when a new version of the app is ready."
              primary="Enable"
              onPrimary={() => void enableNotify()}
              secondary="Not now"
              onSecondary={dismissSoft}
              onClose={dismissSoft}
            />
          )}
        </div>
      )}

      <Dialog
        open={iosHelp}
        onClose={() => setIosHelp(false)}
        title="Install on iPhone or iPad"
        description="Safari only — Chrome on iOS can't install PWAs."
      >
        <ol className="space-y-3 text-sm text-foreground">
          <li className="flex gap-3">
            <span className="grid size-6 shrink-0 place-items-center rounded-ctl bg-accent tabular-nums text-xs font-medium">1</span>
            <span>Tap the <Share className="mx-1 inline size-3.5 align-text-bottom text-primary" aria-hidden /> Share button in Safari.</span>
          </li>
          <li className="flex gap-3">
            <span className="grid size-6 shrink-0 place-items-center rounded-ctl bg-accent tabular-nums text-xs font-medium">2</span>
            <span>Scroll and choose <strong>Add to Home Screen</strong>.</span>
          </li>
          <li className="flex gap-3">
            <span className="grid size-6 shrink-0 place-items-center rounded-ctl bg-accent tabular-nums text-xs font-medium">3</span>
            <span>Tap <strong>Add</strong>. Open Check-ins from your home screen anytime.</span>
          </li>
        </ol>
        <div className="mt-5 flex justify-end">
          <Button onClick={() => { setIosHelp(false); dismissSoft(); }}>Got it</Button>
        </div>
      </Dialog>
    </>
  );
}

function BannerRow({
  icon, title, body, primary, onPrimary, primaryLoading, secondary, onSecondary, onClose,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  primary?: string;
  onPrimary?: () => void;
  primaryLoading?: boolean;
  secondary?: string;
  onSecondary?: () => void;
  onClose?: () => void;
}) {
  return (
    <div className="flex gap-3">
      <span className="mt-1 grid size-9 shrink-0 place-items-center rounded-xl bg-accent">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="font-medium leading-tight">{title}</p>
          {onClose && (
            <button type="button" onClick={onClose} className="btn btn-ghost btn-icon btn-sm -mt-1 -mr-1" aria-label="Dismiss">
              <X className="size-4" />
            </button>
          )}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{body}</p>
        {(primary || secondary) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {primary && onPrimary && (
              <Button size="sm" loading={primaryLoading} onClick={onPrimary}>{primary}</Button>
            )}
            {secondary && onSecondary && (
              <Button size="sm" variant="ghost" onClick={onSecondary}>{secondary}</Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
