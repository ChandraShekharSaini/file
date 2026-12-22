import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { FullPageLoader } from "../../components/ui/loader";
import { api, get, setCsrfToken } from "../../lib/api";
import type { Session, User } from "../../types/api";

interface AuthState { user: User | null; setUser(u: User): void; loading: boolean; /** Set while a sign-in or sign-out is in progress. */ transition: Transition; login(e: string, p: string): Promise<void>; logout(): Promise<void> }
type Transition = "signing-in" | "signing-out" | null;
const LABEL = { "signing-in": "Signing you in", "signing-out": "Signing you out" } as const;
// Keep the loading screen up at least this long so a fast response never flashes it.
const MIN_MS = 700;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const Ctx = createContext<AuthState>(null!);

// The session lives in an httpOnly cookie the page can't read, so remember that a login
// happened. Visitors who never signed in (the public check-in page) then skip /auth/me
// entirely instead of logging a 401 on every load.
const HINT = "has_session";
const hint = {
  get: () => { try { return localStorage.getItem(HINT) === "1"; } catch { return false; } },
  set: () => { try { localStorage.setItem(HINT, "1"); } catch { /* storage unavailable */ } },
  clear: () => { try { localStorage.removeItem(HINT); } catch { /* storage unavailable */ } },
};

// Shared so React StrictMode's double effect run (dev) issues a single request.
let restoring: Promise<Session | null> | null = null;
function restoreSession(): Promise<Session | null> {
  if (!hint.get()) return Promise.resolve(null);
  restoring ??= get<Session>("/auth/me")
    .catch(() => { hint.clear(); return null; })
    .finally(() => { restoring = null; });
  return restoring;
}
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [transition, setTransition] = useState<Transition>(null);

  useEffect(() => {
    restoreSession()
      .then((s) => { if (s) { setCsrfToken(s.csrf_token); setUser(s.user); } })
      .finally(() => setLoading(false));
  }, []);

  /** Run an auth event behind the full-screen loader (always cleared, even when it throws). */
  const withLoader = async (kind: NonNullable<Transition>, run: () => Promise<void>) => {
    setTransition(kind);
    const started = Date.now();
    try {
      await run();
      await wait(Math.max(0, MIN_MS - (Date.now() - started)));
    } finally {
      setTransition(null);
    }
  };

  const login = (email: string, password: string) => withLoader("signing-in", async () => {
    const s = (await api.post<{ data: Session }>("/auth/login", { email, password })).data.data;
    setCsrfToken(s.csrf_token);
    hint.set();
    try { sessionStorage.setItem("tour-pending", "1"); } catch { /* storage unavailable */ }
    setUser(s.user);
  });
  const logout = () => withLoader("signing-out", async () => {
    await api.post("/auth/logout").catch(() => undefined);
    setCsrfToken("");
    hint.clear();
    setUser(null);
  });
  return (
    <Ctx.Provider value={{ user, setUser, loading, transition, login, logout }}>
      {children}
      {transition && <div className="fixed inset-0 z-70" role="alert" aria-live="assertive"><FullPageLoader label={LABEL[transition]} /></div>}
    </Ctx.Provider>
  );
}
