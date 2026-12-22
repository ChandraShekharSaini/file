import * as Menu from "@radix-ui/react-dropdown-menu";
import { Ellipsis, type LucideIcon } from "lucide-react";
import { cn } from "../../lib/utils";

export type RowAction =
  | "separator"
  | { label: string; icon?: LucideIcon; onSelect?: () => void; href?: string; tone?: "danger"; disabled?: boolean };

const item = "flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm font-medium text-ink outline-none transition-colors " +
  "data-[highlighted]:bg-tint data-[highlighted]:text-deep data-[disabled]:pointer-events-none data-[disabled]:opacity-40";

/**
 * Three-dot row menu for tables. Opens an action list with full keyboard support (arrows, Home/End,
 * type-ahead, Escape). Clicks inside never reach the table row, so row-level "open" handlers stay quiet.
 * Pass `"separator"` between groups; mark destructive items with `tone: "danger"`.
 */
export function RowActions({ label, items }: { label: string; items: RowAction[] }) {
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <button type="button" aria-label={label} onClick={stop} onKeyDown={(e) => e.key === "Enter" && e.stopPropagation()}
          className="btn btn-ghost btn-icon hover:bg-tint hover:text-deep data-[state=open]:bg-tint data-[state=open]:text-deep">
          <Ellipsis className="size-5" aria-hidden />
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={4} collisionPadding={16} onClick={stop} onKeyDown={stop}
          className="z-50 min-w-52 origin-(--radix-dropdown-menu-content-transform-origin) rounded-2xl border border-line bg-card p-2 text-ink shadow-xl">
          {items.map((a, i) => a === "separator" ? <Menu.Separator key={i} className="my-2 h-px bg-line" /> : (
            <Menu.Item key={a.label} disabled={a.disabled} asChild={!!a.href} onSelect={a.onSelect}
              className={cn(item, a.tone === "danger" && "text-danger data-[highlighted]:bg-danger/10 data-[highlighted]:text-danger")}>
              {a.href ? <a href={a.href}>{a.icon && <a.icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />}{a.label}</a>
                : <>{a.icon && <a.icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />}{a.label}</>}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
