import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

/**
 * Right-hand side panel (Radix Dialog): focus trap, Esc to close, click outside to close, inert page behind it.
 * Full width on phones, `max-w-md` (or `wide`) from 640px. Slides in from the edge.
 */
export function Sheet({ open, onClose, title, description, header, footer, children, wide }: {
  open: boolean; onClose(): void; title: string; description?: string;
  /** Replaces the default title row (the title still names the dialog for screen readers). */
  header?: ReactNode; footer?: ReactNode; children: ReactNode; wide?: boolean;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="sheet-overlay fixed inset-0 z-40 bg-ink/50" />
        <DialogPrimitive.Content
          className={cn("sheet-panel fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-line bg-card text-card-foreground outline-none sm:w-[28rem]", wide && "sm:w-[36rem]")}>
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0 flex-1">
              {header ?? <DialogPrimitive.Title className="font-display text-xl font-bold">{title}</DialogPrimitive.Title>}
              {header
                ? <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
                : null}
              <DialogPrimitive.Description className={cn("mt-1 text-sm text-muted-foreground", (!description || !!header) && "sr-only")}>{description ?? title}</DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close aria-label="Close"
              className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-ink transition-colors hover:bg-ground">
              <X className="size-4" aria-hidden />
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
          {footer && <div className="shrink-0 border-t border-line bg-card px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
