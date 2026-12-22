import type { ComponentType } from "react";
import { Navigate, Outlet, createBrowserRouter, type RouteObject } from "react-router-dom";
import { AppLayout } from "../components/layout/AppLayout";
import { PublicShell } from "../components/layout/PublicShell";
import { FullPageLoader, RouteProgress } from "../components/ui/loader";
import { useAuth } from "../features/auth/AuthContext";
import { atLeast } from "../lib/roles";
import { NotFound, Unauthorized } from "../pages/Status";
import type { Role } from "../types/api";

/** `min` is the lowest role allowed in; anything above it passes too (hierarchy). */
function Protected({ min, children }: { min?: Role; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoader label="Signing you in" />;
  if (!user) return <Navigate to="/login" replace />;
  if (min && !atLeast(user, min)) return <Navigate to="/unauthorized" replace />;
  return <>{children}</>;
}

function Home() {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  return <Navigate to={user ? "/dashboard" : "/check-in"} replace />;
}

type Page = () => Promise<{ default: ComponentType }>;

/**
 * Code-split route: the page's JS downloads on demand. While it does, the router keeps the current page
 * on screen and the top progress bar runs, so navigation never flashes blank.
 */
const page = (load: Page, min?: Role): Pick<RouteObject, "lazy"> => ({
  lazy: async () => {
    const Page = (await load()).default;
    return { Component: () => (min ? <Protected min={min}><Page /></Protected> : <Page />) };
  },
});

/** Root route: RouteProgress reads router state (useNavigation), so it has to render inside the router. */
function Root() {
  return <><Outlet /><RouteProgress /></>;
}

const routes: RouteObject[] = [
  { path: "/login", ...page(() => import("../pages/Login")), HydrateFallback: FullPageLoader },
  { path: "/", element: <Home />, HydrateFallback: FullPageLoader },
  {
    element: <PublicShell />, HydrateFallback: FullPageLoader,
    children: [
      { path: "/check-in", ...page(() => import("../features/leads/NewLead")) },
      { path: "/new-lead", element: <Navigate to="/check-in" replace /> },
    ],
  },
  {
    element: <Protected><AppLayout /></Protected>, HydrateFallback: FullPageLoader,
    children: [
      { path: "/dashboard", ...page(() => import("../features/dashboard/Dashboard")) },
      { path: "/check-ins", ...page(() => import("../features/leads/LeadHistory")) },
      { path: "/check-ins/new", ...page(() => import("../features/leads/StaffNewLead")) },
      { path: "/events", ...page(() => import("../features/events/Events")) },
      { path: "/leads", element: <Navigate to="/check-ins" replace /> },
      { path: "/brands", ...page(() => import("../features/brands/Brands"), "super_admin") },
      { path: "/brands/:id", ...page(() => import("../features/brands/BrandDetail"), "super_admin") },
      { path: "/sub-brands/:id", ...page(() => import("../features/sub-brands/SubBrandDetail"), "sub_brand_admin") },
      { path: "/sub-brand-settings", ...page(() => import("../features/sub-brands/SubBrandSettings"), "sub_brand_admin") },
      { path: "/brand-settings", ...page(() => import("../features/brands/BrandSettings"), "admin") },
      { path: "/sub-brands", ...page(() => import("../features/sub-brands/SubBrands"), "admin") },
      { path: "/team", ...page(() => import("../features/team/Team"), "sub_brand_admin") },
      { path: "/audit", ...page(() => import("../features/audit/AuditLogs"), "admin") },
      { path: "/guide", ...page(() => import("../features/guide/Guide")) },
      { path: "/profile", ...page(() => import("../pages/Profile")) },
      { path: "/unauthorized", element: <Unauthorized /> },
    ],
  },
  { path: "*", element: <NotFound /> },
];
export const router = createBrowserRouter([{ element: <Root />, HydrateFallback: FullPageLoader, children: routes }]);
