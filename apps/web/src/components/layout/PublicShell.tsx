import { Link, Outlet } from "react-router-dom";
import { useAuth } from "../../features/auth/AuthContext";
import { ThemeToggle } from "../ui";
import { Logo } from "./Logo";

/** Chrome for the public reception form: no login required. */
export function PublicShell() {
  const { user } = useAuth();
  return (
    <div className="min-h-dvh bg-ground">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-(--page-pad)">
        <Logo />
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Link to={user ? "/dashboard" : "/login"} className="btn btn-secondary">
            {user ? "Dashboard" : "Staff sign in"}
          </Link>
        </div>
      </header>
      <main id="content" className="mx-auto max-w-6xl px-(--page-pad) pb-16 pt-6"><Outlet /></main>
    </div>
  );
}
