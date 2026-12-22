import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { router } from "./app/router";
import { PwaPrompt } from "./components/PwaPrompt";
import { ToastProvider } from "./components/ui";
import { AuthProvider } from "./features/auth/AuthContext";
import { PlanLimitDialog } from "./features/plan/PlanLimitDialog";
import { queryClient } from "./lib/query-client";
import "./index.css";

// The service worker is only for production builds. A worker left over from an earlier build/preview on
// localhost would keep serving a stale cached app (and its "precaching without revision" warning) in dev.
if (import.meta.env.DEV && "serviceWorker" in navigator) {
  void navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => void r.unregister()));
  void caches?.keys().then((ks) => ks.forEach((k) => void caches.delete(k)));
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider><ToastProvider><RouterProvider router={router} /><PwaPrompt /><PlanLimitDialog /></ToastProvider></AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
