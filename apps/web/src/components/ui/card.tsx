import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

export const Card = ({ children, className }: { children: ReactNode; className?: string }) =>
  <section className={cn("surface text-card-foreground", className)}>{children}</section>;

export const CardHeader = ({ title, description, action }: { title: string; description?: string; action?: ReactNode }) => (
  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
    <div><h2 className="leading-tight">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}</div>
    {action}
  </div>
);

export function StatCard({ label, value, icon: Icon, hint, loading }:
  { label: string; value: ReactNode; icon: LucideIcon; hint?: string; loading?: boolean }) {
  return (
    <Card className="p-card">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <span className="grid size-10 place-items-center rounded-xl bg-tint text-deep"><Icon className="size-5" aria-hidden /></span>
      </div>
      {loading ? <div className="mt-3 h-8 w-20 animate-pulse rounded bg-ground" />
        : <p className="mt-2 font-display text-4xl font-extrabold tracking-tight tabular-nums">{value}</p>}
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
}
