import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { Check } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

/** shadcn/ui Checkbox (Radix). */
export function Checkbox({ className, ...p }: ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root {...p}
      className={cn("grid size-5 shrink-0 place-items-center rounded-full border-[1.5px] border-field bg-ground transition-colors hover:border-brand",
        "data-[state=checked]:border-brand data-[state=checked]:bg-brand data-[state=checked]:text-white disabled:cursor-not-allowed disabled:opacity-50", className)}>
      <CheckboxPrimitive.Indicator><Check className="size-3.5" aria-hidden /></CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}
