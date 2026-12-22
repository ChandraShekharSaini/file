import { Search, SlidersHorizontal, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { cn } from "../../lib/utils";
import { Button } from "./button";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

/** Pill search box used in list toolbars. */
export function SearchField({ value, onChange, placeholder, label }: { value: string; onChange(v: string): void; placeholder: string; label: string }) {
  return (
    <div className="group flex min-h-11 flex-1 items-center gap-3 rounded-full border border-line bg-ground px-4 shadow-xs transition-all duration-150 hover:border-field focus-within:border-brand focus-within:bg-card focus-within:ring-4 focus-within:ring-brand/12">
      <Search className="size-5 shrink-0 text-muted-foreground group-focus-within:text-brand" aria-hidden />
      <input type="search" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent outline-none! placeholder:text-muted-foreground/70 [&::-webkit-search-cancel-button]:hidden" />
      {value && <button type="button" onClick={() => onChange("")} aria-label="Clear search" className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-line/60 hover:text-ink"><X className="size-4" aria-hidden /></button>}
    </div>
  );
}

/** Labelled row inside a filter panel. */
export const PanelField = ({ label, children }: { label: string; children: ReactNode }) =>
  <label className="block space-y-2"><span className="text-sm font-medium text-ink">{label}</span>{children}</label>;

/**
 * One "Filters" button that opens a panel holding every filter except search. The panel edits a draft;
 * nothing changes in the list until "Apply filters". `onOpen` should copy the live values into the draft.
 */
export function FilterPopover({ count, onOpen, onApply, onReset, resetDisabled, children }:
  { count: number; onOpen(): void; onApply(): void; onReset(): void; resetDisabled?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={(o) => { if (o) onOpen(); setOpen(o); }}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={count ? `Filters, ${count} applied` : "Filters"}
          className={cn("btn btn-secondary", (open || count > 0) && "bg-tint")}>
          <SlidersHorizontal className="size-5" aria-hidden />Filters
          {count > 0 && <span className="grid size-5 place-items-center rounded-full bg-brand text-xs font-bold text-white tabular-nums">{count}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-[min(24rem,calc(100vw-2rem))] shadow-xl">
        <form onSubmit={(e) => { e.preventDefault(); onApply(); setOpen(false); }}>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="text-base">Filters</h2>
            <button type="button" onClick={onReset} disabled={resetDisabled}
              className="btn btn-ghost btn-sm text-brand">Reset</button>
          </div>
          <div className="max-h-[min(60dvh,32rem)] space-y-4 overflow-y-auto p-4">{children}</div>
          <div className="flex items-center justify-end gap-2 border-t border-line p-4">
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" size="sm">Apply filters</Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}

/** Removable chips for every applied filter, plus "Clear all". */
export function FilterChips({ chips, onClear }: { chips: { key: string; label: string; remove(): void }[]; onClear(): void }) {
  if (chips.length === 0) return null;
  return (
    <ul className="flex flex-wrap items-center gap-2 px-4 pb-4" aria-label="Applied filters">
      {chips.map((c) => (
        <li key={c.key}>
          <button type="button" onClick={c.remove} aria-label={`Remove filter ${c.label}`}
            className="inline-flex min-h-8 items-center gap-2 rounded-full border border-blush bg-tint pl-3 pr-2 text-sm font-medium text-deep transition-colors hover:bg-blush/50">
            {c.label}<X className="size-4" aria-hidden />
          </button>
        </li>
      ))}
      <li><button type="button" onClick={onClear} className="min-h-8 px-2 text-sm font-medium text-muted-foreground hover:text-ink hover:underline">Clear all</button></li>
    </ul>
  );
}
