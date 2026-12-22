import { useQuery } from "@tanstack/react-query";
import { Command as Cmdk } from "cmdk";
import { Building2, ClipboardList, CornerDownLeft, Layers, Search, Users, type LucideIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { get } from "../../lib/api";
import { useDebounced } from "../../lib/useDebounced";
import type { SearchHit, SearchKind, SearchResults } from "../../types/api";

export type PaletteTarget = { to: string; label: string; icon: LucideIcon };

const KIND_ICON: Record<SearchKind, LucideIcon> = { check_in: ClipboardList, sub_brand: Layers, brand: Building2, person: Users };
const hitPath = (kind: SearchKind, h: SearchHit) => ({
  check_in: `/check-ins?q=${encodeURIComponent(h.ref ?? h.title)}`,
  sub_brand: `/sub-brands/${h.id}`,
  brand: `/brands/${h.id}`,
  person: "/team",
}[kind]);

const MIN_CHARS = 2;
const itemCls = "flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm outline-none data-[selected=true]:bg-tint data-[selected=true]:text-deep";
const headingCls = "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-muted-foreground";

/**
 * Global search (Cmd/Ctrl+K). One request to /search returns check-ins, sub-brands, brands and
 * people, already limited by the API to what this user's role may open. Page shortcuts are filtered
 * locally from the sidebar entries, so they follow the same role rules.
 */
export function CommandPalette({ open, onOpenChange, pages }: { open: boolean; onOpenChange(o: boolean): void; pages: PaletteTarget[] }) {
  return (
    <Cmdk.Dialog open={open} onOpenChange={onOpenChange} label="Search" shouldFilter={false} loop
      overlayClassName="fixed inset-0 z-50 bg-ink/50"
      contentClassName="fixed left-1/2 top-[12vh] z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-card text-ink shadow-xl outline-none">
      {/* Mounted only while open, so the typed term resets every time it closes. */}
      <PaletteBody pages={pages} onClose={() => onOpenChange(false)} />
    </Cmdk.Dialog>
  );
}

function PaletteBody({ pages, onClose }: { pages: PaletteTarget[]; onClose(): void }) {
  const nav = useNavigate();
  const [term, setTerm] = useState("");
  const q = useDebounced(term.trim(), 200);
  const searching = q.length >= MIN_CHARS;

  const results = useQuery({
    queryKey: ["search", q], enabled: searching, staleTime: 30_000,
    queryFn: () => get<SearchResults>("/search", { q, limit: 6 }), placeholderData: (prev) => prev,
  });

  const matchedPages = useMemo(() => {
    const t = term.trim().toLowerCase();
    return t ? pages.filter((p) => p.label.toLowerCase().includes(t)) : pages;
  }, [pages, term]);

  const go = (to: string) => { onClose(); nav(to); };
  // The first request for a new term is in flight, or the term changed since the last response.
  const pending = searching && (results.isFetching || results.data?.query !== q);
  const groups = searching ? results.data?.groups ?? [] : [];
  const nothing = searching && !pending && !results.isError && groups.length === 0 && matchedPages.length === 0;

  return (
    <>
      <div className="m-3 flex items-center gap-3 rounded-full border border-line bg-ground px-4 focus-within:border-brand focus-within:bg-card">
        <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <Cmdk.Input value={term} onValueChange={setTerm} autoFocus placeholder="Search check-ins, sub-brands, people, pages…"
          className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none! placeholder:text-muted-foreground/70" />
        <kbd className="hidden shrink-0 rounded-full border border-line bg-card px-2 py-0.5 font-sans text-xs text-muted-foreground sm:block" aria-hidden>Esc</kbd>
      </div>

      <Cmdk.List className="max-h-[min(24rem,60dvh)] overflow-y-auto p-2">
        {searching && (
          <Cmdk.Group className={headingCls}>
            <Cmdk.Item value={`all-${q}`} onSelect={() => go(`/check-ins?q=${encodeURIComponent(q)}`)} className={itemCls}>
              <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="truncate">Search all check-ins for “{q}”</span>
              <CornerDownLeft className="ml-auto size-4 shrink-0 text-muted-foreground" aria-hidden />
            </Cmdk.Item>
          </Cmdk.Group>
        )}

        {groups.map((g) => {
          const Icon = KIND_ICON[g.kind];
          return (
            <Cmdk.Group key={g.kind} heading={g.total > g.hits.length ? `${g.label} · ${g.total}` : g.label} className={headingCls}>
              {g.hits.map((h) => (
                <Cmdk.Item key={`${g.kind}-${h.id}`} value={`${g.kind}-${h.id}`} onSelect={() => go(hitPath(g.kind, h))} className={itemCls}>
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-ground text-muted-foreground"><Icon className="size-4" aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{h.title}</span>
                    {h.subtitle && <span className="block truncate text-xs text-muted-foreground">{h.subtitle}</span>}
                  </span>
                  {h.meta && <span className="shrink-0 text-xs text-muted-foreground">{h.meta}</span>}
                </Cmdk.Item>
              ))}
            </Cmdk.Group>
          );
        })}

        {matchedPages.length > 0 && (
          <Cmdk.Group heading="Go to" className={headingCls}>
            {matchedPages.map((p) => (
              <Cmdk.Item key={p.to} value={`page-${p.to}`} onSelect={() => go(p.to)} className={itemCls}>
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-ground text-muted-foreground"><p.icon className="size-4" aria-hidden /></span>
                {p.label}
              </Cmdk.Item>
            ))}
          </Cmdk.Group>
        )}

        <div role="status" aria-live="polite">
          {pending && <p className="px-3 py-4 text-center text-sm text-muted-foreground">Searching…</p>}
          {results.isError && <p className="px-3 py-4 text-center text-sm text-destructive">Search failed. Try again.</p>}
          {nothing && <p className="px-3 py-6 text-center text-sm text-muted-foreground">No results for “{q}”.</p>}
          {!searching && term.trim().length > 0 && matchedPages.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted-foreground">Keep typing to search…</p>}
        </div>
      </Cmdk.List>

      <div className="flex items-center gap-4 border-t border-line bg-ground px-4 py-2 text-xs text-muted-foreground">
        <span><kbd className="font-sans">↑↓</kbd> to move</span>
        <span><kbd className="font-sans">↵</kbd> to open</span>
        <span className="ml-auto hidden sm:block">Only shows what your role can access</span>
      </div>
    </>
  );
}
