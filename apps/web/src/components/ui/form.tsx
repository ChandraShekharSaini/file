import type { LucideIcon } from "lucide-react";
import { CircleAlert, Eye, EyeOff } from "lucide-react";
import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { cn } from "../../lib/utils";
import { bare, icon as iconStyle, surface, surfaceArea } from "./fieldStyles";
import { Label } from "./label";


export function Field({ label, error, hint, children, htmlFor }:
  { label: string; error?: string; hint?: string; children: ReactNode; htmlFor: string }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p id={`${htmlFor}-err`} role="alert" className="flex items-center gap-2 text-sm font-medium text-danger"><CircleAlert className="size-4 shrink-0" aria-hidden />{error}</p>}
    </div>
  );
}

type Base = { label: string; error?: string; hint?: string };

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & Base & {
  large?: boolean;
  icon?: LucideIcon;
  /** Show/hide toggle for password fields. Defaults to true when type is password. */
  revealable?: boolean;
}>(
  function Input({ label, error, hint, className, large, icon: Icon, id, type, revealable, ...p }, ref) {
    const uid = useId(); const fid = id ?? uid;
    const canReveal = revealable ?? type === "password";
    const [visible, setVisible] = useState(false);
    const inputType = canReveal && type === "password" ? (visible ? "text" : "password") : type;
    return (
      <Field label={label} error={error} hint={hint} htmlFor={fid}>
        <div className={cn(surface, large && "min-h-12", className)}>
          {Icon && <Icon className={iconStyle} aria-hidden />}
          <input ref={ref} id={fid} type={inputType} aria-invalid={!!error} aria-describedby={error ? `${fid}-err` : undefined} {...p}
            className={cn(bare, large && "min-h-11")} />
          {canReveal && type === "password" && (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setVisible((v) => !v)}
              className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-line/60 hover:text-ink"
              aria-label={visible ? "Hide password" : "Show password"}
              aria-pressed={visible}
            >
              {visible ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </button>
          )}
        </div>
      </Field>
    );
  });

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & Base>(
  function Textarea({ label, error, hint, className, id, ...p }, ref) {
    const uid = useId(); const fid = id ?? uid;
    return (
      <Field label={label} error={error} hint={hint} htmlFor={fid}>
        <div className={cn(surfaceArea, "items-start py-2", className)}>
          <textarea ref={ref} id={fid} aria-invalid={!!error} rows={3} {...p} className={cn(bare, "min-h-16 resize-y")} />
        </div>
      </Field>
    );
  });
