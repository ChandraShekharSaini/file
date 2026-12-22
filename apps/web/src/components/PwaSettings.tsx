import { useQuery } from "@tanstack/react-query";
import { Bell, BellOff, CheckCircle2, Download, Laptop, MonitorSmartphone, Share, Smartphone, Tablet } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "../features/auth/AuthContext";
import {
  dismissInstallPrompt, isIos, isStandalone, notificationPermission, showAppNotification, type BeforeInstallPromptEvent,
} from "../lib/pwa";
import { currentSubscription, disablePush, enablePush, getPushConfig, pushSupported } from "../lib/push";
import { atLeast } from "../lib/roles";
import { Button, Card, CardHeader, Switch, useToast } from "./ui";
import { Dialog } from "./ui/dialog";

const GUIDE = [
  { icon: Smartphone, title: "Android (Chrome)", steps: ["Tap Install app above, or open the ⋮ menu.", "Choose Install app (or Add to Home screen).", "Open Check-ins from your home screen."] },
  { icon: Tablet, title: "iPhone and iPad (Safari)", steps: ["Open this site in Safari.", "Tap the Share button.", "Choose Add to Home Screen, then Add."] },
  { icon: Laptop, title: "Windows, Mac and Linux (Chrome or Edge)", steps: ["Click Install app above, or the install icon in the address bar.", "Confirm Install.", "Open it from your Start menu, Dock or desktop."] },
];

/** Profile controls: install as an app on any device, and check-in alerts on this device. */
export function PwaSettings() {
  const toast = useToast();
  const { user } = useAuth();
  const gets = atLeast(user, "manager") && user?.role !== "super_admin"; // admins, sub-brand admins and managers are told about check-ins
  const [standalone, setStandalone] = useState(isStandalone);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [perm, setPerm] = useState(notificationPermission);
  const [subscribed, setSubscribed] = useState(false);
  const [iosHelp, setIosHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const cfg = useQuery({ queryKey: ["push-config"], queryFn: getPushConfig, enabled: pushSupported() && gets, retry: false });

  useEffect(() => { void currentSubscription().then((s) => setSubscribed(!!s)).catch(() => undefined); }, []);
  useEffect(() => {
    const mq = window.matchMedia("(display-mode: standalone)");
    const sync = () => setStandalone(isStandalone());
    mq.addEventListener?.("change", sync);
    const onBip = (e: Event) => { e.preventDefault(); setDeferred(e as BeforeInstallPromptEvent); };
    const onInstalled = () => { setDeferred(null); setStandalone(true); };
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onInstalled);
    return () => { mq.removeEventListener?.("change", sync); window.removeEventListener("beforeinstallprompt", onBip); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  const install = async () => {
    if (isIos() && !deferred) { setIosHelp(true); return; }
    if (!deferred) { toast.error("Your browser didn't offer an install prompt. Use the steps below for your device."); return; }
    setBusy(true);
    try {
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      if (outcome === "accepted") { dismissInstallPrompt(); setDeferred(null); toast.success("Installing Check-ins…"); }
    } finally { setBusy(false); }
  };

  const togglePush = async (on: boolean) => {
    setPushBusy(true);
    try {
      if (!on) { await disablePush(); setSubscribed(false); toast.success("Check-in alerts are off on this device"); return; }
      const r = await enablePush();
      setPerm(notificationPermission());
      if (r === "granted") {
        setSubscribed(true);
        toast.success("You'll be alerted about new check-ins on this device");
        void showAppNotification("Check-in alerts are on", { body: "We'll tell you the moment a visitor checks in.", tag: "push-on", url: "/check-ins" });
      } else if (r === "denied") toast.error("Notifications are blocked. Allow them in your browser or system settings.");
      else toast.error("Push alerts aren't set up on the server yet. New check-ins still appear in the bell.");
    } catch (e) { toast.error((e as Error).message || "Couldn't change alerts"); }
    finally { setPushBusy(false); }
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      const ok = await showAppNotification("Test notification", { body: "Check-ins can reach you on this device.", tag: "pwa-test", url: "/profile" });
      if (ok) toast.success("Test notification sent"); else toast.error("Allow notifications first, then try again");
    } finally { setTesting(false); }
  };

  const installAvailable = Boolean(deferred) || (isIos() && !standalone);
  const pushUnsupported = !pushSupported();
  const serverOff = cfg.data && !cfg.data.enabled;

  return (
    <>
      <Card>
        <CardHeader title="App on this device" description="Install Check-ins and choose how you're notified." action={<MonitorSmartphone className="size-5 text-muted-foreground" aria-hidden />} />
        <div className="divide-y divide-line">
          <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="font-medium">Install as app</p>
              <p className="text-sm text-muted-foreground">
                {standalone ? "You're using the installed app." : installAvailable ? "Full screen, a home-screen icon, and it opens instantly." : "Follow the steps below for your device."}
              </p>
            </div>
            {standalone ? (
              <span className="inline-flex items-center gap-2 self-start rounded-xl bg-accent px-3 py-2 text-sm font-medium text-accent-foreground sm:self-auto"><CheckCircle2 className="size-4 text-primary" aria-hidden /> Installed</span>
            ) : (
              <Button variant="outline" onClick={() => void install()} loading={busy} disabled={!installAvailable}><Download className="size-4" /> Install app</Button>
            )}
          </div>

          {!standalone && (
            <details className="group p-5">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-medium">How to install on each device<span className="text-muted-foreground transition-transform group-open:rotate-45" aria-hidden>+</span></summary>
              <div className="mt-3 grid gap-3">
                {GUIDE.map(({ icon: Icon, title, steps }) => (
                  <section key={title} className="rounded-2xl border border-line bg-ground p-4">
                    <h3 className="flex items-center gap-2 font-display text-sm font-bold"><Icon className="size-4 text-brand" aria-hidden />{title}</h3>
                    <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
                  </section>
                ))}
              </div>
            </details>
          )}

          <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="flex items-center gap-2 font-medium">
                {subscribed && perm === "granted" ? <Bell className="size-4 text-primary" aria-hidden /> : <BellOff className="size-4 text-muted-foreground" aria-hidden />}
                Check-in alerts
              </p>
              <p className="text-sm text-muted-foreground">
                {!gets ? "Only admins, sub-brand admins and managers are alerted about check-ins."
                  : pushUnsupported ? "This browser doesn't support push alerts. New check-ins still appear in the bell."
                  : perm === "denied" ? "Blocked in browser settings. Re-enable them there to use this."
                  : serverOff ? "Push alerts aren't set up on the server yet. New check-ins still appear in the bell."
                  : "Get an alert on this device the moment a visitor checks in, even when the app is closed."}
              </p>
            </div>
            <Switch label="Enable check-in alerts on this device" checked={subscribed && perm === "granted"} loading={pushBusy}
              disabled={!gets || pushUnsupported || perm === "denied" || !!serverOff || pushBusy} onChange={(v) => void togglePush(v)} />
          </div>

          {perm !== "unsupported" && (
            <div className="flex items-center justify-between gap-4 p-5">
              <p className="text-sm text-muted-foreground">Show a sample alert on this device.</p>
              <Button variant="ghost" size="sm" loading={testing} onClick={() => void sendTest()}>Test</Button>
            </div>
          )}
        </div>
      </Card>

      <Dialog open={iosHelp} onClose={() => setIosHelp(false)} title="Install on iPhone or iPad" description="Use Safari's Share sheet to add Check-ins to your Home Screen.">
        <ol className="space-y-3 text-sm">
          <li className="flex gap-3"><span className="grid size-6 shrink-0 place-items-center rounded-ctl bg-accent text-xs font-medium tabular-nums">1</span><span>Tap <Share className="mx-1 inline size-4 align-text-bottom text-primary" aria-hidden /> Share in Safari.</span></li>
          <li className="flex gap-3"><span className="grid size-6 shrink-0 place-items-center rounded-ctl bg-accent text-xs font-medium tabular-nums">2</span><span>Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</span></li>
        </ol>
        <div className="mt-5 flex justify-end"><Button onClick={() => setIosHelp(false)}>Got it</Button></div>
      </Dialog>
    </>
  );
}
