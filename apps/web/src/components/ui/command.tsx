import { Command as CommandPrimitive } from "cmdk";
import { Search } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

/** shadcn/ui Command (cmdk): the searchable list behind the Combobox. */
export function Command({ className, ...p }: ComponentProps<typeof CommandPrimitive>) {
  return <CommandPrimitive {...p} className={cn("flex w-full flex-col overflow-hidden rounded-2xl bg-card text-ink", className)} />;
}

export function CommandInput({ className, ...p }: ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <div className="m-2 flex items-center gap-2 rounded-full border border-line bg-ground px-3.5 focus-within:border-brand focus-within:bg-card">
      <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <CommandPrimitive.Input {...p}
        className={cn("h-10 w-full bg-transparent text-sm outline-none! placeholder:text-muted-foreground disabled:opacity-50", className)} />
    </div>
  );
}

export function CommandList({ className, ...p }: ComponentProps<typeof CommandPrimitive.List>) {
  return <CommandPrimitive.List {...p} className={cn("max-h-64 overflow-y-auto overflow-x-hidden p-1", className)} />;
}

export function CommandEmpty({ className, ...p }: ComponentProps<typeof CommandPrimitive.Empty>) {
  return <CommandPrimitive.Empty {...p} className={cn("px-3 py-6 text-center text-sm text-muted-foreground", className)} />;
}

export function CommandGroup({ className, ...p }: ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group {...p}
      className={cn("overflow-hidden text-foreground [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2",
        "[&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-muted-foreground", className)} />
  );
}

export function CommandItem({ className, ...p }: ComponentProps<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item {...p}
      className={cn("relative flex cursor-default select-none items-center gap-2 rounded-ctl px-2 py-2 text-sm outline-none",
        "data-[selected=true]:bg-tint data-[selected=true]:text-deep data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50", className)} />
  );
}
