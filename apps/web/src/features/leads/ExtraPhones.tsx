import { Phone, Plus, X } from "lucide-react";
import { Controller, useFormContext } from "react-hook-form";
import { z } from "zod";
import { Input } from "../../components/ui";

export const MAX_EXTRA_PHONES = 4;

/** Blank boxes are allowed (they are ignored on save); a filled one must look like a phone number. */
export const extraPhonesShape = z.array(
  z.string().trim().max(32).refine((v) => !v || v.replace(/\D/g, "").length >= 7, "Enter a valid phone number"),
).max(MAX_EXTRA_PHONES);

/** More contact numbers for the same customer. The number above stays the main one. */
export function ExtraPhones() {
  const { control } = useFormContext<{ extra_phones: string[] }>();
  return (
    <Controller control={control} name="extra_phones" render={({ field, fieldState }) => {
      const list: string[] = field.value ?? [];
      const errs = Array.isArray(fieldState.error) ? (fieldState.error as ({ message?: string } | undefined)[]) : [];
      const set = (i: number, v: string) => field.onChange(list.map((x, j) => (j === i ? v : x)));
      return (
        <div className="space-y-3">
          {list.map((value, i) => (
            <div key={i} className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <Input icon={Phone} label={`Phone number ${i + 2}`} type="tel" inputMode="tel" placeholder="+91 98765 43210" autoComplete="off"
                  value={value} onChange={(e) => set(i, e.target.value)} error={errs[i]?.message} />
              </div>
              <button type="button" onClick={() => field.onChange(list.filter((_, j) => j !== i))} aria-label={`Remove phone number ${i + 2}`}
                className="mt-8 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-ground hover:text-danger"><X className="size-4" aria-hidden /></button>
            </div>
          ))}
          {list.length < MAX_EXTRA_PHONES && (
            <button type="button" onClick={() => field.onChange([...list, ""])}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-brand hover:underline">
              <Plus className="size-4" aria-hidden />Add another phone number
            </button>
          )}
        </div>
      );
    }} />
  );
}
