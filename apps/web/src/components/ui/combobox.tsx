import { Check, ChevronsUpDown, Loader2, type LucideIcon } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { cn } from "../../lib/utils";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "./command";
import { Field } from "./form";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

export type ComboboxOption = {
  value: string;
  label: string;
  /** Options sharing a group render under one heading and are searchable by it. */
  group?: string;
  /** Text shown in the closed trigger instead of `label` (e.g. "Moon & Baker · SSA India"). */
  display?: string;
  disabled?: boolean;
};

type Props = {
  value: string;
  onChange(value: string): void;
  options: ComboboxOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  /** Visible label for form usage. Omit for compact filters and pass `ariaLabel`. */
  label?: string;
  ariaLabel?: string;
  /** Adds a leading option that maps to value "" (e.g. "All brands"). */
  allLabel?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  loading?: boolean;
  autoFocus?: boolean;
  icon?: LucideIcon;
  /** Show the search box. Defaults to on once there are more than 6 options. */
  searchable?: boolean;
  size?: "sm" | "default" | "lg";
  className?: string;
};

const ALL = "__all__";
const HEIGHT = { sm: "min-h-9", default: "min-h-11", lg: "min-h-12 text-base" } as const;

/** The one select used across the app: a searchable, optionally grouped combobox (Popover + Command) for form fields (`label`) and toolbar filters (`ariaLabel`). */
export function Combobox({ value, onChange, options, placeholder = "Select…", searchPlaceholder = "Search…", emptyText = "No results found", label, ariaLabel, allLabel, error, hint,
  required, disabled, loading, autoFocus, icon: Icon, searchable, size, className }: Props) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  const showSearch = searchable ?? options.length > 6;
  const sz = size ?? (label ? "default" : "sm");

  const groups = useMemo(() => {
    const m = new Map<string, ComboboxOption[]>();
    for (const o of options) m.set(o.group ?? "", [...(m.get(o.group ?? "") ?? []), o]);
    return [...m.entries()];
  }, [options]);

  const pick = (v: string) => { onChange(v); setOpen(false); };
  const item = (o: ComboboxOption) => (
    <CommandItem key={o.value} value={o.value} keywords={[o.label, o.group ?? ""]} disabled={o.disabled} onSelect={() => pick(o.value)}>
      <span className="flex-1 truncate">{o.label}</span>
      <Check className={cn("size-4 text-brand", o.value === value ? "opacity-100" : "opacity-0")} aria-hidden />
    </CommandItem>
  );

  const control = (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <button type="button" role="combobox" id={uid} aria-expanded={open} aria-required={required} aria-label={label ? undefined : ariaLabel}
          aria-invalid={!!error} aria-describedby={error ? `${uid}-err` : undefined} disabled={disabled} autoFocus={autoFocus}
          className={cn("group flex w-full items-center gap-3 rounded-full border border-line bg-ground px-4 text-left text-sm text-ink shadow-xs transition-all duration-150 hover:border-field aria-expanded:border-brand aria-expanded:bg-card",
            "focus-visible:border-brand focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-brand/12 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-danger",
            HEIGHT[sz], !label && "w-auto min-w-40", className)}>
          {Icon && <Icon className="size-4.5 shrink-0 text-muted-foreground" aria-hidden />}
          <span className={cn("flex-1 truncate", !selected && !(allLabel && !value) && "text-muted-foreground")}>
            {selected ? (selected.display ?? selected.label) : allLabel && !value ? allLabel : placeholder}
          </span>
          {loading ? <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden /> : <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-48">
        <Command>
          {showSearch && <CommandInput placeholder={searchPlaceholder} aria-label={label ?? ariaLabel} />}
          <CommandList>
            {loading ? <p className="px-3 py-6 text-center text-sm text-muted-foreground">Loading…</p> : <CommandEmpty>{emptyText}</CommandEmpty>}
            {!loading && allLabel && (
              <CommandItem value={ALL} keywords={[allLabel]} onSelect={() => pick("")}>
                <span className="flex-1 truncate">{allLabel}</span>
                <Check className={cn("size-4 text-brand", value === "" ? "opacity-100" : "opacity-0")} aria-hidden />
              </CommandItem>
            )}
            {!loading && groups.map(([g, items]) => g
              ? <CommandGroup key={g} heading={g}>{items.map(item)}</CommandGroup>
              : <CommandGroup key="">{items.map(item)}</CommandGroup>)}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
  return label ? <Field label={label} error={error} hint={hint} htmlFor={uid}>{control}</Field> : control;
}
