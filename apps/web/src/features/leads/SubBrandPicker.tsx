import { Check, CircleAlert } from "lucide-react";
import { BrandMark, Combobox, Skeleton } from "../../components/ui";
import { cn, initials } from "../../lib/utils";
import type { SubBrand } from "../../types/api";

type Props = { options: SubBrand[]; value: string; onChange(id: string): void; error?: string; loading: boolean; failed: boolean };

/** Cards while the list is short enough to scan, a searchable list once it isn't. */
export function SubBrandPicker({ options, value, onChange, error, loading, failed }: Props) {
  const message = error ?? (failed ? "Could not load sub-brands" : undefined);
  if (loading) return <div className="grid gap-3 sm:grid-cols-2"><Skeleton className="h-20" /><Skeleton className="h-20" /></div>;
  if (options.length > 6) return (
    <Combobox label="Sub-brand" size="lg" searchable value={value} onChange={onChange} placeholder="Search sub-brand or brand" searchPlaceholder="Search sub-brand or brand" emptyText="No matching sub-brands"
      options={options.map((s) => ({ value: s.id, label: s.name, group: s.brand.name, display: `${s.name} - ${s.brand.name}` }))} error={message} />
  );
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium" aria-hidden>Sub-brand</p>
      <div role="radiogroup" aria-label="Sub-brand" aria-invalid={!!message} className="grid gap-3 sm:grid-cols-2">
        {options.map((s) => {
          const on = value === s.id;
          return (
            <button key={s.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(s.id)}
              className={cn("relative flex min-h-20 cursor-pointer items-center gap-3 rounded-2xl border-2 p-3.5 text-left transition-all duration-150 active:scale-[0.99]",
                on ? "border-brand bg-tint" : "border-line bg-card hover:border-blush hover:bg-tint/40")}>
              {s.logo_url ? <BrandMark name={s.name} logoUrl={s.logo_url} bg={s.logo_bg} className="size-11 text-base" /> : <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl font-display text-base font-extrabold transition-colors", on ? "bg-brand text-white" : "bg-ground text-deep ring-1 ring-line ring-inset")} aria-hidden>{initials(s.name)}</span>}
              <span className="min-w-0 flex-1"><span className="block truncate font-display text-base font-bold">{s.name}</span><span className="block truncate text-sm text-muted-foreground">{s.brand.name}</span></span>
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors", on ? "border-brand bg-brand text-white" : "border-line")} aria-hidden>{on && <Check className="size-4" strokeWidth={3} />}</span>
            </button>
          );
        })}
      </div>
      {message && <p role="alert" className="flex items-center gap-1.5 text-sm font-medium text-danger"><CircleAlert className="size-4" aria-hidden />{message}</p>}
    </div>
  );
}
