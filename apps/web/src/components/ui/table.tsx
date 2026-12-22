import { ChevronLeft, ChevronRight, Inbox } from "lucide-react";
import { type ReactNode, useState } from "react";
import { cn } from "../../lib/utils";
import { Button } from "./button";
import { Loader } from "./loader";

/**
 * Horizontally scrollable table. The table keeps a minimum width so columns never squash or hide;
 * narrower screens scroll sideways. The first column stays pinned, and soft edge shadows show
 * when more content sits off-screen. Keyboard users can focus the region and scroll with the arrow keys.
 */
/** `busy`: a refetch (page, filter, sort) is in flight. The old rows stay visible but dimmed, with a loader on top. */
export function Table({ children, label = "Table", min = "48rem", stickyFirst = true, busy = false, tour }:
  { children: ReactNode; label?: string; min?: string; stickyFirst?: boolean; busy?: boolean; /** Anchor for the guided tour. */ tour?: string }) {
  const [scrolled, setScrolled] = useState(false);
  return (
    <div data-tour={tour} role="region" aria-label={`${label}, scrolls horizontally`} tabIndex={0} data-scrolled={scrolled || undefined}
      onScroll={(e) => setScrolled(e.currentTarget.scrollLeft > 0)}
      aria-busy={busy || undefined} className={cn("table-scroll relative", stickyFirst && "table-sticky")}>
      <table className={cn("w-full text-left text-sm transition-opacity duration-150", busy && "pointer-events-none opacity-50")} style={{ minWidth: min }}>{children}</table>
      {busy && <div className="pointer-events-none absolute inset-x-0 top-24 grid h-0 place-items-center"><span className="rounded-full bg-card p-3 shadow-lg ring-1 ring-line"><Loader size="md" label="Updating results" /></span></div>}
    </div>
  );
}
export const Th = ({ children, className, ...rest }: { children?: ReactNode; className?: string; "aria-sort"?: "ascending" | "descending" }) =>
  <th scope="col" {...rest} className={cn("whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground", className)}>{children}</th>;
export const Td = ({ children, className, title }: { children?: ReactNode; className?: string; title?: string }) =>
  <td title={title} className={cn("whitespace-nowrap px-4 py-3 align-middle", className)}>{children}</td>;

export const Skeleton = ({ className }: { className?: string }) => <div className={cn("animate-pulse rounded bg-ground", className)} />;

export const TableSkeleton = ({ cols, rows = 6 }: { cols: number; rows?: number }) => (
  <tbody>{Array.from({ length: rows }, (_, r) => (
    <tr key={r}>{Array.from({ length: cols }, (_, c) => <Td key={c}><Skeleton className="h-4 w-full max-w-32" /></Td>)}</tr>
  ))}</tbody>
);

export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-tint text-deep"><Inbox className="size-6" aria-hidden /></span>
      <p className="mt-3 font-display font-bold">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Pagination({ page, pageSize, total, onPage }:
  { page: number; pageSize: number; total: number; onPage(p: number): void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-muted-foreground">
      <span>Showing <b className="text-ink">{from}–{Math.min(page * pageSize, total)}</b> of <b className="text-ink">{total}</b></span>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="size-4" />Prev</Button>
        <span className="tabular-nums">{page} / {pages}</span>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next<ChevronRight className="size-4" /></Button>
      </div>
    </div>
  );
}

export const PageHeader = ({ title, description, action }: { title: string; description?: string; action?: ReactNode }) => (
  <div data-tour="page-header" className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-5">
    <div><h1 className="break-words">{title}</h1>
      {description && <p className="mt-1 max-w-prose text-sm text-muted-foreground">{description}</p>}</div>
    {action}
  </div>
);
