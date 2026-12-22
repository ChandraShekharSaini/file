import { ArrowLeft, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { atLeast } from "../lib/roles";
import { cn } from "../lib/utils";
import type { Role, User } from "../types/api";

/** Set by sign-in so the tour opens once per login (not on a page refresh). */
export const TOUR_PENDING_KEY = "tour-pending";
/** Fired to replay the tour on demand, for example from the Guide page. */
export const TOUR_EVENT = "start-tour";

interface TourStep {
  id: string;
  title: string;
  text: string;
  /** CSS selector of the element to spotlight. Missing or hidden: the step shows centred. */
  target?: string;
  /** Page to open before showing the step. */
  route?: string;
  /** Lowest role that gets the step. */
  min?: Role;
  /** Skip the step entirely when its target isn't on screen (for example the sidebar on a phone). */
  optional?: boolean;
  /** Exclude these roles. */
  not?: Role[];
}

const STEPS: TourStep[] = [
  { id: "welcome", title: "Welcome to your portal", text: "This quick tour shows you around, one step at a time. It takes about a minute, and you can skip it whenever you like." },
  { id: "sidebar", title: "Your menu", text: "Everything you can use lives here. The arrow at the top collapses it to icons, and the menu only lists pages your role can open.", target: '[data-tour="sidebar"]', optional: true },
  { id: "new", title: "Check a visitor in", text: "Register a walk-in or a phone enquiry from here. A returning customer goes back to their manager; you can also choose one yourself.", target: '[data-tour="new-checkin"]', optional: true },
  { id: "search", title: "Search everything", text: "Find check-ins, sub-brands, brands, people and pages from anywhere. Shortcut: press Ctrl+K (Cmd+K on Mac), or just /.", target: '[data-tour="search"]' },
  { id: "dashboard", title: "Dashboard", text: "Today, this week, this month and your daily average at a glance. Switch the date range to change what the charts show.", route: "/dashboard", target: '[data-tour="dash-range"]' },
  { id: "toolbar", title: "Find any check-in", text: "Search by name, email or phone, and open Filters to narrow by sub-brand, manager, status, source or date. Active filters appear as chips you can remove.", route: "/check-ins", target: '[data-tour="leads-toolbar"]' },
  { id: "table", title: "Open a check-in", text: "Click any row to open its details on the right: contact info, status, value, drawings and who it is assigned to. Use Export CSV for a spreadsheet of your current filters.", route: "/check-ins", target: '[data-tour="leads-table"]' },
  { id: "brands", title: "Brands", text: "Create brands, switch them on or off and set their logos. A brand groups its sub-brands and admins.", route: "/brands", target: '[data-tour="page-header"]', min: "super_admin" },
  { id: "subbrands", title: "Sub-brands", text: "Each sub-brand is a desk visitors can choose on the reception form. Assign an owner, add managers and set a logo.", route: "/sub-brands", target: '[data-tour="page-header"]', min: "admin" },
  { id: "team", title: "Your team", text: "See everyone as an org chart, or switch to the table. Add people, edit them and deactivate access. Zoom with + and −, and Fit shows it all.", route: "/team", target: '[data-tour="team-view"]', min: "sub_brand_admin" },
  { id: "audit", title: "Audit logs", text: "A record of who did what and when. Visitor details and passwords are never stored here.", route: "/audit", target: '[data-tour="page-header"]', min: "admin" },
  { id: "account", title: "Your account", text: "Change your name or password, switch light and dark mode, and sign out from here.", target: '[data-tour="account"]' },
  { id: "guide", title: "Need help later?", text: "The Guide has step-by-step instructions for every part of the portal, and you can replay this tour from it any time.", route: "/guide", target: '[data-tour="nav-/guide"]', optional: true },
  { id: "done", title: "You're all set", text: "That's the whole portal. Start with a check-in or open the dashboard. Welcome aboard.", route: "/dashboard" },
];

const visible = (el: Element | null): el is HTMLElement => {
  if (!el) return false;
  const r = (el as HTMLElement).getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};
/** First on-screen match (the sidebar exists twice: desktop and the phone drawer). */
const find = (sel: string) => [...document.querySelectorAll(sel)].find(visible) ?? null;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PAD = 8;
const CARD_W = 360;

export function Tour({ user, open, onClose }: { user: User; open: boolean; onClose(): void }) {
  const nav = useNavigate();
  const loc = useLocation();
  const steps = useMemo(() => STEPS.filter((s) => (!s.min || atLeast(user, s.min)) && !s.not?.includes(user.role)), [user]);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [ready, setReady] = useState(false);
  const step = steps[i];
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = useState(200);
  const dir = useRef(1);
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });

  // Always start from the first step when (re)opened.
  useEffect(() => { if (open) { setI(0); setRect(null); setReady(false); } }, [open]);

  // Go to the step's page, wait for its target, and skip optional steps whose target isn't there.
  useEffect(() => {
    if (!open || !step) return;
    let dead = false;
    setReady(false);
    (async () => {
      if (step.route && loc.pathname !== step.route) nav(step.route);
      let el: HTMLElement | null = null;
      if (step.target) {
        for (let t = 0; t < 25 && !dead; t++) { el = find(step.target) as HTMLElement | null; if (el) break; await wait(100); }
      } else await wait(150);
      if (dead) return;
      if (!el && step.optional && step.target) { setI((n) => Math.min(steps.length - 1, Math.max(0, n + dir.current))); return; }
      el?.scrollIntoView({ block: "center", inline: "nearest", behavior: "auto" });
      await wait(60);
      if (dead) return;
      setRect(el ? el.getBoundingClientRect() : null);
      setReady(true);
    })();
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, i, step?.id]);

  // Keep the spotlight on its target when the window resizes or the page scrolls.
  const track = useCallback(() => {
    setVp({ w: window.innerWidth, h: window.innerHeight });
    if (!step?.target) return;
    const el = find(step.target);
    if (el) setRect(el.getBoundingClientRect());
  }, [step]);
  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", track);
    window.addEventListener("scroll", track, true);
    return () => { window.removeEventListener("resize", track); window.removeEventListener("scroll", track, true); };
  }, [open, track]);

  useLayoutEffect(() => { if (cardRef.current) setCardH(cardRef.current.offsetHeight); }, [i, ready, vp.w]);

  const finish = useCallback(() => { try { sessionStorage.removeItem(TOUR_PENDING_KEY); } catch { /* storage unavailable */ } onClose(); }, [onClose]);
  const next = useCallback(() => { dir.current = 1; if (i >= steps.length - 1) finish(); else setI(i + 1); }, [i, steps.length, finish]);
  const back = useCallback(() => { dir.current = -1; setI(Math.max(0, i - 1)); }, [i]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      else if (e.key === "ArrowRight" || e.key === "Enter") { if ((e.target as HTMLElement).tagName !== "BUTTON" || e.key === "ArrowRight") { e.preventDefault(); next(); } }
      else if (e.key === "ArrowLeft") { e.preventDefault(); back(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, next, back, finish]);

  if (!open || !step) return null;

  const mobile = vp.w < 640;
  const spot = ready && rect ? { top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 } : null;

  // Card placement: beside the target when there is room, otherwise below or above it; pinned to the bottom on phones.
  let cardStyle: React.CSSProperties;
  if (mobile) cardStyle = { left: 12, right: 12, bottom: 12 };
  else if (!spot) cardStyle = { left: "50%", top: "50%", transform: "translate(-50%, -50%)", width: CARD_W };
  else {
    const gap = 16;
    const fits = (n: number, size: number, max: number) => n >= 12 && n + size <= max - 12;
    let top: number, left: number;
    if (fits(spot.left + spot.width + gap, CARD_W, vp.w)) { left = spot.left + spot.width + gap; top = spot.top; }
    else if (fits(spot.left - gap - CARD_W, CARD_W, vp.w)) { left = spot.left - gap - CARD_W; top = spot.top; }
    else { left = spot.left + spot.width / 2 - CARD_W / 2; top = spot.top + spot.height + gap; if (top + cardH > vp.h - 12) top = spot.top - gap - cardH; }
    left = Math.min(Math.max(12, left), vp.w - CARD_W - 12);
    top = Math.min(Math.max(12, top), vp.h - cardH - 12);
    cardStyle = { left, top, width: CARD_W };
  }

  return (
    <div className="fixed inset-0 z-80" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text">
      {/* Dims everything except the spotlight and blocks clicks on the page behind. */}
      <div className="absolute inset-0" aria-hidden />
      {spot ? (
        <div aria-hidden className="pointer-events-none absolute rounded-2xl ring-2 ring-white/90 transition-all duration-300 ease-out"
          style={{ ...spot, boxShadow: "0 0 0 9999px color-mix(in oklab, var(--ink) 62%, transparent)" }} />
      ) : <div aria-hidden className="absolute inset-0 bg-ink/60" />}

      <div ref={cardRef} style={cardStyle}
        className={cn("absolute rounded-3xl border border-line bg-card p-5 text-ink shadow-xl transition-opacity duration-200", ready ? "opacity-100" : "opacity-0")}>
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-semibold tracking-wide text-brand uppercase">Step {i + 1} of {steps.length}</p>
          <button type="button" onClick={finish} aria-label="Skip tour" className="btn btn-ghost btn-icon btn-sm -mt-2 -mr-2"><X className="size-4" /></button>
        </div>
        <h2 id="tour-title" className="mt-1 text-xl">{step.title}</h2>
        <p id="tour-text" className="mt-2 text-sm text-muted-foreground">{step.text}</p>

        <div className="mt-4 flex items-center gap-1.5" aria-hidden>
          {steps.map((s, n) => <span key={s.id} className={cn("h-1.5 rounded-full transition-all", n === i ? "w-6 bg-brand" : n < i ? "w-1.5 bg-brand/50" : "w-1.5 bg-line")} />)}
        </div>

        <div className="mt-5 flex items-center justify-between gap-2">
          <button type="button" onClick={finish} className="btn btn-ghost btn-sm">Skip tour</button>
          <div className="flex items-center gap-2">
            {i > 0 && <button type="button" onClick={back} className="btn btn-secondary btn-sm"><ArrowLeft className="size-4" aria-hidden />Back</button>}
            <button type="button" autoFocus onClick={next} className="btn btn-primary btn-sm">{i === steps.length - 1 ? "Finish" : "Next"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
