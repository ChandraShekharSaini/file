import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

const tones = {
  success: "bg-success/15 text-success",
  neutral: "bg-ground text-muted-foreground ring-1 ring-line ring-inset",
  info: "bg-tint text-deep",
  danger: "bg-danger/15 text-danger",
};
export const Badge = ({ tone = "neutral", children }: { tone?: keyof typeof tones; children: ReactNode }) =>
  <span className={cn("inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold", tones[tone])}>{children}</span>;

export const StatusBadge = ({ active }: { active: boolean }) =>
  <Badge tone={active ? "success" : "neutral"}>{active ? "Active" : "Inactive"}</Badge>;
