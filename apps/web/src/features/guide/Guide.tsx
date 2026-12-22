import { BookOpen, Building2, Compass, ClipboardList, CornerDownRight, KeyRound, LayoutDashboard, Layers, Lightbulb, Rocket, ScrollText, Terminal, UserPlus, Users, type LucideIcon } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Alert, Badge, Button, Card, PageHeader } from "../../components/ui";
import { TOUR_EVENT } from "../../components/Tour";
import { ROLE_LABEL, ROLES, atLeast } from "../../lib/roles";
import { cn } from "../../lib/utils";
import type { Role } from "../../types/api";
import { useAuth } from "../auth/AuthContext";

interface Step { title: string; text: string; to?: { path: string; label: string } }
interface Section {
  id: string; title: string; icon: LucideIcon; summary: string;
  /** Lowest role that sees the section. */
  min: Role; steps: Step[]; tips?: string[];
}

const SECTIONS: Section[] = [
  {
    id: "start", title: "Quick start", icon: Rocket, min: "manager",
    summary: "Five minutes from sign-in to your first check-in.",
    steps: [
      { title: "Sign in", text: "Use the work email and password your admin gave you. If you don't have an account, ask your brand admin or sub brand admin to create one for you." },
      { title: "Find your way around", text: "The sidebar on the left holds every page you can use. The icon on its top right collapses it to icons only, and your choice is remembered." },
      { title: "Search anything", text: "Press Ctrl+K (Cmd+K on Mac), or just press / , to search check-ins, sub-brands, brands, people and pages from anywhere." },
      { title: "Install the app (optional)", text: "On your phone or tablet, use \"Install app\" in the sidebar, or Add to Home Screen in Safari. It opens like a normal app and keeps the reception form handy." },
      { title: "Sign out when you leave", text: "Use Sign out at the bottom of the sidebar, especially on a shared reception computer." },
    ],
    tips: ["Your name and role show in the top bar. Open Profile there to change your name or password."],
  },
  {
    id: "check-in", title: "Check a visitor in", icon: UserPlus, min: "manager",
    summary: "Visitors fill in the public form at /check-in on the front desk tablet. Signed-in staff use \"New check-in\", which has more control.",
    steps: [
      { title: "Visitor: open the reception form", text: "Keep the /check-in page open on the front desk tablet. No sign-in is needed. The manager is chosen automatically.", to: { path: "/check-in", label: "Open the public form" } },
      { title: "Staff: choose New check-in", text: "Use it for a walk-in you are registering yourself, or to log a phone enquiry after a sales call.", to: { path: "/check-ins/new", label: "New check-in" } },
      { title: "Pick the store", text: "Pick the sub-brand, then one of its stores. A tablet bookmarked as /check-in?store=Hyderabad has that store chosen once the sub-brand is." },
      { title: "Fill in the details", text: "Name, phone, email, location, how they heard about us, whether they are new or existing, and the reason. Project stage, product and drawings are optional." },
      { title: "Drawings", text: "Staff can drag in PDF, JPG or PNG files up to 4 MB. For larger or CAD files, paste a shared https link." },
      { title: "Who gets it", text: "Managers at the chosen store take it. A returning customer (same phone or email) goes back to the manager they dealt with if that manager is at this store; otherwise the one with the fewest active leads. Signed-in staff can choose any manager of the sub-brand from either store, and must if the earlier one is unavailable." },
      { title: "Interested in both sub-brands", text: "After saving, confirm \"Yes, register with ...\" to create a second, separate check-in under the other sub-brand." },
    ],
    tips: ["Submitting twice by accident is safe. Duplicate taps are recognised and only one check-in is created.", "Photos are no longer collected."],
  },
  {
    id: "dashboard", title: "Read the dashboard", icon: LayoutDashboard, min: "manager",
    summary: "A live picture of visitor traffic for the brands and sub-brands you can see.",
    steps: [
      { title: "Choose a store", text: "Sub brand admins and above can narrow the whole dashboard to one store location." },
      { title: "Check the headline numbers", text: "Today, this week, this month and the daily average sit at the top.", to: { path: "/dashboard", label: "Open dashboard" } },
      { title: "Change the date range", text: "Use the 7, 30 or 90 day switch to change what the charts and breakdowns cover." },
      { title: "Compare brands, sub-brands and managers", text: "The \"Where visitors went\" card has tabs for each. Longer bars mean more check-ins." },
      { title: "Jump to the latest visitors", text: "\"View all\" on the recent check-ins card opens the full list." },
    ],
  },
  {
    id: "check-ins", title: "Find and manage check-ins", icon: ClipboardList, min: "manager",
    summary: "Search, filter, review and export every check-in you have access to.",
    steps: [
      { title: "Open Check-ins", text: "Managers see only their own check-ins. Everyone above sees the whole scope of their brand or sub-brand.", to: { path: "/check-ins", label: "Open check-ins" } },
      { title: "Search", text: "Type a name, email or phone number. Results update as you type." },
      { title: "Filter", text: "\"Filters\" narrows by store, sub-brand, manager, status, type, lead source, customer type, stage, product and date. Nothing changes until you press Apply filters." },
      { title: "Open a check-in", text: "Click a row. The details panel shows contact details, the enquiry, values, drawings and who it is assigned to." },
      { title: "Keep it up to date", text: "Change the status (New, In progress, Won, Lost) as the lead moves. Won and Lost no longer count towards a manager's workload. \"Edit details\" changes the rest, including quotation and order value." },
      { title: "Reassign", text: "Pick another manager in the details panel. Managers can hand over their own check-ins; they then disappear from their list." },
      { title: "Export to CSV", text: "\"Export CSV\" downloads what your current filters show. Leave Sub-brand on all to combine both. Values stay on their own rows and are never added across sub-brands." },
    ],
    tips: ["Reassigning a sub-brand's owner doesn't move existing check-ins.", "Click the reference chip in the details panel to copy the full reference."],
  },
  {
    id: "brands", title: "Set up brands", icon: Building2, min: "admin",
    summary: "Brands are the top level. Each brand has admins and one or more sub-brands.",
    steps: [
      { title: "Open Brands (super admin) or Brand settings (admin)", text: "Super admins create and switch brands on and off. Admins edit the brand they run.", to: { path: "/brands", label: "Open brands" } },
      { title: "Create the brand", text: "Give it a name and a short description." },
      { title: "Add the logo", text: "Paste the https link to the logo image. If it needs a backdrop, for example a white logo, pick a background colour. Without a logo the brand shows its initials." },
      { title: "Assign admins", text: "Create an admin in Team and attach them to the brand. An admin can only see and manage the brands they are attached to." },
    ],
    tips: ["Turning a brand off stops all its sub-brands taking check-ins. Turn it back on any time."],
  },
  {
    id: "sub-brands", title: "Set up sub-brands", icon: Layers, min: "sub_brand_admin",
    summary: "A sub-brand is a desk or business unit visitors can choose on the reception form.",
    steps: [
      { title: "Open Sub-brands", text: "Admins manage every sub-brand in their brands. Sub brand admins edit their own in Sub-brand settings.", to: { path: "/sub-brands", label: "Open sub-brands" } },
      { title: "Create a sub-brand", text: "Pick the brand, name it, and choose its owner (a sub brand admin). The owner manages that sub-brand's team." },
      { title: "Add managers", text: "Create managers in Team and give each a sub-brand and a store. New check-ins go to that store\u2019s manager with the fewest active leads." },
      { title: "Add the logo", text: "Same as a brand: paste a logo link and optionally a backdrop colour. It appears on the reception form and in the team chart." },
      { title: "Switch on or off", text: "Use the switch in the table. A sub-brand with no active manager can't take check-ins until one is added." },
    ],
  },
  {
    id: "team", title: "Manage your team", icon: Users, min: "sub_brand_admin",
    summary: "People, roles and where each person sits. You can only create roles below your own.",
    steps: [
      { title: "Open Team", text: "Chart shows the whole hierarchy as an org chart, Table is a searchable list.", to: { path: "/team", label: "Open team" } },
      { title: "Read the chart", text: "Platform at the top, then brands, sub-brands and their people. Ring colours show the role. Use + and − (or Ctrl+scroll) to zoom, and Fit to see everything." },
      { title: "Add a person", text: "Choose New user, pick a role, then place them: admins in brands, sub brand admins in a brand, managers in a sub-brand." },
      { title: "Edit or deactivate", text: "Click a person in the chart or use the row menu. Deactivating someone blocks sign-in but keeps their history, so reassign their open check-ins too. If they own active sub-brands you'll be asked to reassign those first." },
    ],
    tips: ["Passwords need at least 10 characters.", "You can't deactivate your own account."],
  },
  {
    id: "audit", title: "Review the audit log", icon: ScrollText, min: "admin",
    summary: "A record of who did what and when. Visitor details and passwords are never stored here.",
    steps: [
      { title: "Open Audit logs", text: "Each row shows when it happened, who did it, what happened and which item it affected.", to: { path: "/audit", label: "Open audit logs" } },
      { title: "Filter by area", text: "Use the dropdown to narrow to users and sign-ins, brands, sub-brands or check-ins." },
    ],
  },
  {
    id: "roles", title: "Roles at a glance", icon: KeyRound, min: "manager",
    summary: "Each role sees and manages only what sits below it.",
    steps: [],
  },
  {
    id: "faq", title: "Troubleshooting", icon: Lightbulb, min: "manager",
    summary: "The usual hiccups and what to do.",
    steps: [
      { title: "A sub-brand is missing on the reception form", text: "It's switched off, its brand is switched off, or it has no active manager. Ask a sub brand admin or admin to check." },
      { title: "I can't sign in", text: "Check your email and password, and that your account is active. Ask your admin to reset your access if needed." },
      { title: "The app looks out of date", text: "Refresh the page. If an update banner appears, accept it. Installed apps update the next time you open them." },
      { title: "A logo shows initials instead of an image", text: "The logo link is empty or can't be loaded. Open the brand or sub-brand and paste a working https image link." },
      { title: "The page shows an error loading data", text: "Use the Retry button. If it keeps happening, check your connection and tell your admin." },
    ],
  },
  {
    id: "dev", title: "Run and deploy the codebase", icon: Terminal, min: "super_admin",
    summary: "For whoever maintains the app: a monorepo with a FastAPI API and a React web app.",
    steps: [
      { title: "Install", text: "Copy the example env files (cp .env.example .env and cp apps/api/.env.example apps/api/.env), fill in the values, then run npm install and (cd apps/api && uv sync)." },
      { title: "Start the database", text: "Run npm run db:up, then npm run db:migrate to create the tables." },
      { title: "Create the first super admin", text: "From apps/api run: python -m app.cli create-super-admin --email you@company.com --name \"Your Name\". Optional demo data: python -m app.cli seed. Fill in missing sub-brand logos: python -m app.cli set-logos." },
      { title: "Run it", text: "npm run dev starts the API on :8000 and the web app, which proxies /api to it. Use npm run test, npm run lint and npm run build before shipping." },
      { title: "Deploy", text: "Two Vercel projects: apps/api and apps/web. Set the API's environment variables (DATABASE_URL, SECRET_KEY, ENVIRONMENT=production, COOKIE_SECURE, CORS_ORIGINS). The web app forwards /api to the API through the rewrite in apps/web/vercel.json, and VITE_API_BASE_URL stays empty." },
    ],
    tips: ["Keep production env files in the repo root only, and never commit them."],
  },
];

const ROLE_BLURB: Record<Role, string> = {
  super_admin: "Runs the whole platform: all brands, sub-brands, people and audit logs.",
  admin: "Runs one or more brands: their sub-brands, sub brand admins, managers and audit logs.",
  sub_brand_admin: "Owns sub-brands: edits them and manages their managers.",
  manager: "Sales manager. Registers visitors and enquiries, and works the check-ins assigned to them.",
};

export default function Guide() {
  const { user } = useAuth();
  const sections = useMemo(() => SECTIONS.filter((s) => atLeast(user, s.min)), [user]);

  return (
    <>
      <PageHeader title="Guide" description={`Step-by-step help for using the app as ${user ? ROLE_LABEL[user.role].toLowerCase() : "a team member"}. Only the parts you can use are shown.`}
        action={<Button onClick={() => window.dispatchEvent(new Event(TOUR_EVENT))}><Compass className="size-4" aria-hidden />Take the tour</Button>} />

      <div className="grid items-start gap-(--page-gap) lg:grid-cols-[15rem_minmax(0,1fr)]">
        <nav aria-label="Guide sections" className="surface p-3 lg:sticky lg:top-24">
          <p className="px-3 pt-1 pb-2 text-xs font-semibold tracking-[0.08em] text-field uppercase">On this page</p>
          <ol className="space-y-1">
            {sections.map((s, i) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="flex min-h-10 items-center gap-3 rounded-full px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-ground hover:text-ink">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-tint font-display text-xs font-bold text-deep tabular-nums">{i + 1}</span>
                  <span className="truncate">{s.title}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="page-stack min-w-0">
          <Alert tone="info" title="Short on time?">
            Start with <a href="#start" className="link">Quick start</a>, then <a href="#check-in" className="link">Check a visitor in</a>. Everything else is here when you need it.
          </Alert>

          {sections.map((s, i) => (
            <Card key={s.id} className="scroll-mt-24 overflow-hidden">
              <section id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-24">
                <header className="flex items-start gap-4 border-b border-line p-card">
                  <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-tint text-deep"><s.icon className="size-6" aria-hidden /></span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-muted-foreground tabular-nums">Section {i + 1}</p>
                    <h2 id={`${s.id}-h`} className="text-xl">{s.title}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{s.summary}</p>
                  </div>
                </header>

                <div className="space-y-5 p-card">
                  {s.id === "roles" ? (
                    <ul className="grid gap-3 sm:grid-cols-2">
                      {[...ROLES].reverse().map((r) => (
                        <li key={r} className={cn("rounded-2xl border p-4", user?.role === r ? "border-brand bg-tint" : "border-line bg-card")}>
                          <p className="flex items-center gap-2 font-display font-bold">{ROLE_LABEL[r]}{user?.role === r && <Badge tone="info">You</Badge>}</p>
                          <p className="mt-1 text-sm text-muted-foreground">{ROLE_BLURB[r]}</p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <ol className="space-y-5">
                      {s.steps.map((st, n) => (
                        <li key={st.title} className="relative flex gap-4">
                          {n < s.steps.length - 1 && <span className="absolute top-9 bottom-[-1.25rem] left-4 w-0.5 bg-line" aria-hidden />}
                          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink font-display text-sm font-bold text-ground tabular-nums" aria-hidden>{n + 1}</span>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <h3 className="font-display text-base font-bold">{st.title}</h3>
                            <p className="mt-1 text-sm text-muted-foreground">{st.text}</p>
                            {st.to && (atLeast(user, "manager") || st.to.path === "/check-in") && (
                              <Link to={st.to.path} className="btn btn-secondary btn-sm mt-3">{st.to.label}</Link>
                            )}
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}

                  {s.tips && s.tips.length > 0 && (
                    <ul className="space-y-2 rounded-2xl border border-blush bg-tint p-4 text-sm" aria-label="Tips">
                      {s.tips.map((t) => <li key={t} className="flex gap-2"><CornerDownRight className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />{t}</li>)}
                    </ul>
                  )}
                </div>
              </section>
            </Card>
          ))}

          <p className="flex items-center gap-2 text-sm text-muted-foreground"><BookOpen className="size-4" aria-hidden />Something missing or unclear? Tell your admin so this guide can be improved.</p>
        </div>
      </div>
    </>
  );
}
