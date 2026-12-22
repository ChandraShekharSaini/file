import { Loader2 } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

type Variant = "primary" | "secondary" | "outline" | "ghost" | "destructive";
type Size = "sm" | "md" | "lg" | "icon";

// primary: charcoal pill + brand arrow chip. secondary/outline: blush border. ghost and icon buttons are plain.
const variants: Record<Variant, string> = {
  primary: "btn-primary",
  secondary: "btn-secondary",
  outline: "btn-secondary",
  ghost: "btn-ghost btn-plain",
  destructive: "btn-danger btn-plain",
};
const sizes: Record<Size, string> = {
  sm: "btn-sm", md: "", lg: "min-h-12", icon: "btn-plain size-11 min-h-0 p-0",
};

export function Button({ variant = "primary", size = "md", loading, className, children, disabled, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }) {
  // The arrow chip is dropped while loading (the spinner is the icon) and for the plain variants.
  const plain = loading || size === "icon";
  return (
    <button {...p} disabled={disabled || loading}
      className={cn("btn", variants[variant], sizes[size], plain && "btn-plain", className)}>
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
