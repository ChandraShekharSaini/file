import { Check, CircleAlert } from "lucide-react";
import { useId } from "react";
import { cn } from "../../lib/utils";

/** A choice between two or three things, shown as equal halves of one control. Use Combobox for longer lists. */
export function Segmented({ label, value, onChange, options, error }:
  { label: string; value: string; onChange(v: string): void; options: { value: string; label: string }[]; error?: string }) {
  const uid = useId();
  return (
    <div className="flex flex-col gap-2">
      <p id={uid} className="text-sm font-medium">{label}</p>
      <div role="radiogroup" aria-labelledby={uid} aria-invalid={!!error}
        className="flex flex-wrap gap-1 rounded-3xl border border-line bg-ground p-1 aria-[invalid=true]:border-danger">
        {options.map((o) => {
          const on = value === o.value;
          return (
            <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)}
              className={cn("flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-center text-sm leading-tight transition-colors",
                on ? "bg-card font-semibold text-deep shadow-sm ring-1 ring-brand ring-inset" : "font-medium text-muted-foreground hover:bg-card hover:text-ink")}>
              {on && <Check className="size-4 shrink-0" strokeWidth={3} aria-hidden />}{o.label}
            </button>
          );
        })}
      </div>
      {error && <p role="alert" className="flex items-center gap-2 text-sm font-medium text-danger"><CircleAlert className="size-4 shrink-0" aria-hidden />{error}</p>}
    </div>
  );
}
