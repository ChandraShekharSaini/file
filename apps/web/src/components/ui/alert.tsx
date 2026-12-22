import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

const tones = {
  error: { card: "border-danger/25 bg-danger/8", edge: "bg-danger", badge: "bg-danger/15 text-danger", title: "text-danger", Icon: CircleAlert },
  warning: { card: "border-warning/30 bg-amber/12", edge: "bg-amber", badge: "bg-amber/25 text-warning", title: "text-warning", Icon: TriangleAlert },
  success: { card: "border-success/25 bg-success/8", edge: "bg-success", badge: "bg-success/15 text-success", title: "text-success", Icon: CircleCheck },
  info: { card: "border-blush bg-tint", edge: "bg-brand", badge: "bg-brand/12 text-brand", title: "text-deep", Icon: Info },
} as const;

export type AlertTone = keyof typeof tones;

/** One look for every message: soft card, coloured left edge, round icon badge, optional actions and dismiss. */
export function Alert({ tone = "info", title, children, actions, onDismiss, className }:
  { tone?: AlertTone; title?: string; children?: ReactNode; actions?: ReactNode; onDismiss?(): void; className?: string }) {
  const t = tones[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"}
      className={cn("relative flex items-start gap-3 overflow-hidden rounded-xl border py-3 pr-4 pl-4 text-sm", t.card, className)}>
      <span className={cn("absolute inset-y-0 left-0 w-1", t.edge)} aria-hidden />
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", t.badge)}><t.Icon className="size-4.5" aria-hidden /></span>
      <div className="min-w-0 flex-1 self-center">
        {title && <p className={cn("font-display font-bold", t.title)}>{title}</p>}
        {children && <div className="text-ink">{children}</div>}
        {actions && <div className="mt-2 flex flex-wrap gap-2">{actions}</div>}
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="Dismiss"
          className="btn btn-ghost btn-icon btn-sm shrink-0">
          <X className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}
