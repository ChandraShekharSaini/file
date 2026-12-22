import { useState } from "react";

const FALLBACK = "/brand/ssa-mark.png";

/** The brand's logo and name; falls back to the built-in SSA India mark when no logo URL is set or it fails to load. */
export function Logo({ className = "", compact = false, brand }: { className?: string; compact?: boolean; brand?: { name: string; logo_url: string | null; logo_bg?: string | null } | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  const src = brand?.logo_url && failed !== brand.logo_url ? brand.logo_url : FALLBACK;
  const name = brand?.name ?? "SSA India";
  return (
    <span className={`flex items-center gap-3 ${className}`}>
      <img src={src} alt={name} referrerPolicy="no-referrer" onError={() => brand?.logo_url && setFailed(brand.logo_url)}
        className="h-9 max-w-16 w-auto rounded-xl bg-white object-contain p-1 ring-1 ring-line" style={src !== FALLBACK && brand?.logo_bg ? { background: brand.logo_bg } : undefined} />
      <span className={`leading-tight ${compact ? "hidden" : ""}`}>
        <span className="block max-w-36 truncate font-display font-extrabold tracking-tight">{name}</span>
        <span className="block text-xs text-muted-foreground">Check-ins</span>
      </span>
    </span>
  );
}
