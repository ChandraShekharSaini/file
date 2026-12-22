import { useState } from "react";
import { cn, initials } from "../../lib/utils";

/** A brand's logo from its URL, or its initials when there is none (or the image can't load). */
export function BrandMark({ name, logoUrl, bg, className }: { name: string; logoUrl?: string | null; bg?: string | null; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const show = !!logoUrl && failed !== logoUrl;
  return (
    <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-xl bg-tint font-display font-extrabold text-deep", show && "bg-white ring-1 ring-line ring-inset", className)} style={show && bg ? { background: bg } : undefined} aria-hidden>
      {show ? <img src={logoUrl!} alt="" referrerPolicy="no-referrer" loading="lazy" onError={() => setFailed(logoUrl!)} className="size-full object-contain p-1" /> : initials(name)}
    </span>
  );
}
