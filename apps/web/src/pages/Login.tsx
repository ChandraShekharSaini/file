import { Lock, Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { Alert, Button, Checkbox, Dialog, Input, ThemeToggle } from "../components/ui";
import { useAuth } from "../features/auth/AuthContext";

const SoonBadge = ({ className = "" }: { className?: string }) =>
  <span className={`rounded-full bg-ink/70 px-2 py-0.5 text-[length:var(--fs-micro)] font-bold tracking-wide text-white uppercase ${className}`}>Soon</span>;

function SsoButton({ label, icon }: { label: string; icon: React.ReactNode }) {
  return (
    <div className="relative">
      <button type="button" disabled aria-label={`Continue with ${label}, coming soon`}
        className="flex min-h-12 w-full cursor-not-allowed items-center justify-center gap-3 rounded-full border border-line bg-card text-base font-medium text-ink opacity-80 shadow-xs">
        {icon}{label}
      </button>
      <SoonBadge className="absolute -top-2 right-3" />
    </div>
  );
}

const GoogleMark = () => (
  <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
    <path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
  </svg>
);
const MicrosoftMark = () => (
  <svg viewBox="0 0 21 21" className="size-5" aria-hidden>
    <rect x="1" y="1" width="9" height="9" fill="#F25022" /><rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
    <rect x="1" y="11" width="9" height="9" fill="#00A4EF" /><rect x="11" y="11" width="9" height="9" fill="#FFB900" />
  </svg>
);

const REMEMBER_KEY = "login-remembered-email";
const readRemembered = () => { try { return localStorage.getItem(REMEMBER_KEY) ?? ""; } catch { return ""; } };

export default function Login() {
  const { user, login } = useAuth();
  const [email, setEmail] = useState(readRemembered);
  const [remember, setRemember] = useState(() => !!readRemembered());
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);
  if (user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(email, password);
      try { remember ? localStorage.setItem(REMEMBER_KEY, email.trim()) : localStorage.removeItem(REMEMBER_KEY); } catch { /* storage unavailable */ }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_0.9fr]">
      {/* Brand panel */}
      <aside className="hidden border-r border-line bg-card lg:flex lg:flex-col">
        <div className="flex flex-1 flex-col justify-between gap-10 p-12 xl:p-16">
          <Link to="/check-in" aria-label="SSA India, go to the check-in page" className="flex w-fit items-center gap-3 rounded-xl transition-opacity hover:opacity-80">
            <img src="/brand/ssa-mark.png" alt="" className="h-11 w-auto" />
            <span className="leading-tight"><span className="block font-display text-base font-extrabold text-ink">SSA India</span><span className="block text-xs text-muted-foreground">Integrating lifestyles</span></span>
          </Link>

          <div className="space-y-4">
            <h1 className="max-w-lg text-balance text-ink lg:text-4xl xl:text-5xl">Every visitor. Every brand. One front desk.</h1>
            <p className="max-w-md text-base text-muted-foreground">Check-ins for Moon &amp; Baker and Tentuff, assigned to the right team the moment a visitor walks in.</p>
          </div>

          <p className="max-w-md text-xs text-muted-foreground">Staff portal for SSA India. Visitor details are only shared with the team being visited.</p>
        </div>
      </aside>

      {/* Sign-in */}
      <section className="flex min-h-dvh flex-col bg-ground">
        <header className="flex items-center justify-between px-5 py-4 sm:px-8">
          <Link to="/check-in" className="flex items-center gap-3 lg:invisible lg:pointer-events-none">
            <img src="/brand/ssa-mark.png" alt="SSA India" className="h-10 w-auto rounded-lg bg-white p-1 ring-1 ring-line" />
            <span className="font-display text-base font-extrabold tracking-tight">SSA India</span>
          </Link>
          <ThemeToggle />
        </header>

        <main className="flex flex-1 items-center justify-center px-5 pb-16 pt-4 sm:px-8">
          <div className="w-full max-w-md">
            <div className="mb-8">
              <h1 className="lg:text-4xl">Welcome back</h1>
              <p className="mt-2 text-muted-foreground">Sign in to check visitors in, track footfall and manage your team.</p>
            </div>

            {/* Single sign-on: not live yet, so both are disabled and clearly marked */}
            <div className="grid grid-cols-2 gap-3">
              <SsoButton label="Google" icon={<GoogleMark />} />
              <SsoButton label="Microsoft" icon={<MicrosoftMark />} />
            </div>
            <div className="my-6 flex items-center gap-4 text-sm text-muted-foreground" aria-hidden>
              <span className="h-px flex-1 bg-line" />or with email<span className="h-px flex-1 bg-line" />
            </div>

            <form onSubmit={submit} className="space-y-4" noValidate>
              <Input label="Email" type="email" icon={Mail} large autoFocus={!email} autoComplete="username" placeholder="you@ssaindia.com"
                value={email} onChange={(e) => setEmail(e.target.value)} required />
              <Input label="Password" type="password" icon={Lock} large autoFocus={!!email} autoComplete="current-password" placeholder="Enter password"
                value={password} onChange={(e) => setPassword(e.target.value)} required />
              <div className="flex flex-wrap items-center justify-between gap-x-4">
                <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 text-sm">
                  <Checkbox checked={remember} onCheckedChange={(v) => setRemember(v === true)} />Remember me
                </label>
                <button type="button" onClick={() => setHelp(true)} className="link min-h-11 text-sm font-medium">Forgot password?</button>
              </div>
              {error && <Alert tone="error">{error}</Alert>}
              <Button type="submit" loading={busy} size="lg" className="w-full">Sign in</Button>
            </form>

            <div className="mt-6 text-center">
              <button type="button" disabled className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted-foreground" aria-label="Email me a sign-in code instead, coming soon">
                Email me a sign-in code instead<SoonBadge />
              </button>
            </div>
            <p className="mt-3 text-center text-sm text-muted-foreground">
              New here? Ask your brand admin to create your account. Visiting a property?{" "}
              <Link to="/check-in" className="link">Check in here</Link>
            </p>
          </div>
        </main>

        <Dialog open={help} onClose={() => setHelp(false)} title="Reset your password" description="Passwords are reset by your admin for now.">
          <div className="space-y-4 text-sm">
            <p>Ask your brand admin or sub-brand admin to set a new password for <b>{email.trim() || "your account"}</b> from the Team page. You can sign in with it straight away.</p>
            <p className="text-muted-foreground">Self-service reset by email is coming soon.</p>
            <div className="flex justify-end"><Button onClick={() => setHelp(false)}>Got it</Button></div>
          </div>
        </Dialog>
      </section>
    </div>
  );
}
