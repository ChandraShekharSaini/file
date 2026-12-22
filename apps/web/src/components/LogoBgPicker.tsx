import { Check } from "lucide-react";
import { cn } from "../lib/utils";

const SWATCHES = [
  { value: "#ffffff", label: "White" }, { value: "#f3f4f6", label: "Light grey" }, { value: "#1f2937", label: "Charcoal" },
  { value: "#000000", label: "Black" }, { value: "#c4121a", label: "Red" },
];

/** Backdrop colour for a logo: quick swatches plus any custom colour. Empty string means the default (white). */
export function LogoBgPicker({ value, onChange }: { value: string; onChange(v: string): void }) {
  const current = value.toLowerCase();
  const custom = !!current && !SWATCHES.some((s) => s.value === current);
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-ink">Logo background</legend>
      <div className="flex flex-wrap items-center gap-2">
        {SWATCHES.map((s) => {
          const on = (current || "#ffffff") === s.value && (!!current || s.value === "#ffffff");
          return (
            <button key={s.value} type="button" title={s.label} aria-label={s.label} aria-pressed={on} onClick={() => onChange(s.value === "#ffffff" ? "" : s.value)}
              className={cn("grid size-10 place-items-center rounded-full border-2 transition-all", on ? "border-brand ring-2 ring-brand/25" : "border-line hover:border-field")} style={{ background: s.value }}>
              {on && <Check className="size-4" strokeWidth={3} style={{ color: ["#ffffff", "#f3f4f6"].includes(s.value) ? "#1f2937" : "#fff" }} aria-hidden />}
            </button>
          );
        })}
        <label title="Custom colour" className={cn("relative grid size-10 cursor-pointer place-items-center overflow-hidden rounded-xl border-2 text-xs font-semibold transition-all", custom ? "border-brand ring-2 ring-brand/25" : "border-dashed border-field hover:border-brand")}
          style={custom ? { background: current } : undefined}>
          {!custom && <span className="text-muted-foreground" aria-hidden>+</span>}
          <input type="color" aria-label="Custom background colour" value={current || "#ffffff"} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
        </label>
        <span className="ml-1 text-xs tabular-nums text-muted-foreground">{current || "Default (white)"}</span>
      </div>
      <p className="text-xs text-muted-foreground">Pick a colour that makes your logo easy to see, for example a dark one behind a white logo.</p>
    </fieldset>
  );
}
