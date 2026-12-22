import { useIsFetching, useIsMutating } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useNavigation } from "react-router-dom";
import { cn } from "../../lib/utils";

const SIZE = { sm: "size-2", md: "size-4", lg: "size-6" } as const;

/**
 * SSA India loader: three blocks like the S-S-A letter tiles of the logo (ink, red, ink)
 * that lift and settle one after another. Respects reduced motion (blocks just pulse softly).
 */
export function Loader({ size = "md", className, label = "Loading" }: { size?: keyof typeof SIZE; className?: string; label?: string }) {
  return (
    <span role="status" aria-label={label} className={cn("inline-flex items-end gap-1", size === "lg" && "gap-2", className)}>
      {[0, 1, 2].map((i) => (
        <i key={i} aria-hidden className={cn("ssa-tile block rounded-sm", SIZE[size], i === 1 ? "bg-brand" : "bg-ink")} style={{ animationDelay: `${i * 140}ms` }} />
      ))}
    </span>
  );
}

/** Whole-screen loader for the first paint and session restore. */
export function FullPageLoader({ label = "Loading" }: { label?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-ground">
      <div className="flex flex-col items-center gap-4">
        <img src="/brand/ssa-mark.png" alt="SSA India" className="h-12 w-auto rounded-xl bg-white p-1 shadow-sm ring-1 ring-line" />
        <Loader size="lg" label={label} />
        <p className="text-sm text-muted-foreground" aria-hidden>{label}</p>
      </div>
    </div>
  );
}

/** Fills the content area while a page is loading. */
export function PageLoader({ label = "Loading page" }: { label?: string }) {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <div className="flex flex-col items-center gap-4"><Loader size="lg" label={label} /><p className="text-sm text-muted-foreground" aria-hidden>{label}</p></div>
    </div>
  );
}

/**
 * Thin brand bar pinned to the top of the window. Runs while a route is being fetched, while
 * any page is waiting for its first data, and while any save/update/delete is in flight. Waits 120ms before showing so quick changes never flicker,
 * then stays at least 400ms so it never blinks.
 */
export function RouteProgress() {
  const nav = useNavigation();
  const loadingData = useIsFetching({ predicate: (q) => q.state.data === undefined }) > 0;
  const saving = useIsMutating() > 0;
  const busy = nav.state !== "idle" || loadingData || saving;
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (busy) { const t = setTimeout(() => setShown(true), 120); return () => clearTimeout(t); }
    if (!shown) return;
    const t = setTimeout(() => setShown(false), 400);
    return () => clearTimeout(t);
  }, [busy, shown]);

  return (
    <div aria-hidden className={cn("pointer-events-none fixed inset-x-0 top-0 z-60 h-1 overflow-hidden transition-opacity duration-300", shown ? "opacity-100" : "opacity-0")}>
      <div className="route-bar h-full w-1/3 rounded-full bg-brand" />
    </div>
  );
}
