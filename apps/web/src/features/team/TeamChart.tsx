import { ChevronDown, Layers, Maximize2, Minus, Plus, Search, Users } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { BrandMark, EmptyState } from "../../components/ui";
import { ROLE_LABEL } from "../../lib/roles";
import { cn, initials } from "../../lib/utils";
import type { AdminSubBrand, Brand, Role, User } from "../../types/api";
import { buildTree, countPeople, filter, type TNode } from "./team-model";

/** One box in the chart: a head (logo / icon) plus the people who run it, and the boxes below it. */
interface CNode { id: string; kind: TNode["kind"]; label: string; sub?: string; desc?: string | null; stats: string[]; inactive?: boolean; brand?: Brand; subBrand?: AdminSubBrand; user?: User; chips: User[]; kids: CNode[]; people: number }

// Ring colour per role, so the level of each person reads at a glance (like the colour-coded avatars in an org chart).
const RING: Record<Role, string> = {
  super_admin: "ring-ink", admin: "ring-brand", sub_brand_admin: "ring-amber", manager: "ring-success",
};
const DOT: Record<Role, string> = {
  super_admin: "bg-ink", admin: "bg-brand", sub_brand_admin: "bg-amber", manager: "bg-success",
};

const plural = (n: number, w: string) => `${n.toLocaleString()} ${w}${n === 1 ? "" : "s"}`;

/** Turns the flat tree (people as nodes) into chart boxes (people as chips on the box they lead). */
function toChart(nodes: TNode[]): CNode {
  const conv = (n: TNode): CNode => {
    const users = n.children.filter((c) => c.user).map((c) => c.user!);
    const nonUsers = n.children.filter((c) => !c.user);
    const leadRoles: Role[] = n.kind === "platform" ? ["super_admin"] : n.kind === "brand" ? ["admin", "sub_brand_admin"] : n.kind === "sub" ? ["sub_brand_admin"] : [];
    const chips = users.filter((u) => leadRoles.includes(u.role));
    const rest = users.filter((u) => !leadRoles.includes(u.role));
    return {
      id: n.id, kind: n.kind, label: n.label, sub: n.kind === "sub" ? n.sub?.brand.name : n.hint, inactive: n.inactive, brand: n.brand, subBrand: n.sub,
      desc: n.brand?.description ?? n.sub?.description,
      stats: n.kind === "brand" ? [plural(nonUsers.filter((c) => c.kind === "sub").length, "sub-brand")]
        : n.kind === "sub" ? [plural(n.sub?.lead_count ?? 0, "check-in")] : [],
      chips, kids: [...nonUsers.map(conv), ...rest.map(leaf)], people: countPeople(n),
    };
  };
  const leaf = (u: User): CNode => ({ id: `u:${u.id}`, kind: "user", label: u.full_name, sub: ROLE_LABEL[u.role], stats: [], inactive: !u.is_active, user: u, chips: [], kids: [], people: 1 });
  const platform = nodes.find((n) => n.kind === "platform");
  const others = nodes.filter((n) => n.kind !== "platform").map(conv);
  if (platform) { const p = conv({ ...platform, children: platform.children }); return { ...p, kids: others }; }
  if (others.length === 1) return others[0];
  return { id: "org", kind: "platform", label: "Your organisation", stats: [], chips: [], kids: others, people: others.reduce((t, o) => t + o.people, 0) };
}

export function TeamChart({ users, brands, subs, me, onEdit }:
  { users: User[]; brands: Brand[]; subs: AdminSubBrand[]; me: User | null; onEdit(u: User): void }) {
  const [q, setQ] = useState("");
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const [manual, setManual] = useState(1);
  // While `auto` is on, the chart always fits the card (on load, resize, fold and search). Zooming by hand turns it off; "Fit" turns it back on.
  const [auto, setAuto] = useState(true);
  const [nat, setNat] = useState({ w: 0, h: 0 });
  const [box, setBox] = useState({ w: 0, h: 0 });
  const scroller = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);

  const query = q.trim().toLowerCase();
  const tree = useMemo(() => buildTree(users, brands, subs), [users, brands, subs]);
  const shown = useMemo(() => (query ? filter(tree, query) : tree), [tree, query]);
  const root = useMemo(() => (shown.length ? toChart(shown) : null), [shown]);

  const toggle = (id: string) => setFolded((s) => { const t = new Set(s); if (t.has(id)) t.delete(id); else t.add(id); return t; });
  const clamp = (z: number) => Math.min(2, Math.max(0.2, Math.round(z * 100) / 100));

  const hasRoot = !!root;
  const zoomRef = useRef(1);
  useEffect(() => {
    const sc = scroller.current, el = inner.current;
    if (!sc || !el) return;
    const PAD = 48;
    const read = () => { setBox({ w: sc.clientWidth - PAD, h: sc.clientHeight - PAD }); setNat({ w: el.offsetWidth, h: el.offsetHeight }); };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(sc); ro.observe(el);
    return () => ro.disconnect();
  }, [hasRoot]);

  // Derived during render: fitted scale while `auto`, otherwise whatever the user chose.
  const fitted = nat.w && box.w ? clamp(Math.min(box.w / nat.w, box.h / nat.h, 1.25)) : 1;
  const zoom = auto ? fitted : manual;
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);
  const zoomBy = (d: number) => { setManual(clamp(zoom + d)); setAuto(false); };

  // Ctrl/Cmd + wheel (or trackpad pinch) zooms the chart instead of the page.
  useEffect(() => {
    const sc = scroller.current;
    if (!sc) return;
    const onWheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); setAuto(false); setManual(clamp(zoomRef.current - e.deltaY * 0.005)); };
    sc.addEventListener("wheel", onWheel, { passive: false });
    return () => sc.removeEventListener("wheel", onWheel);
  }, [hasRoot]);

  const render = (n: CNode, depth: number): React.ReactNode => {
    const open = !!query || !folded.has(n.id);
    return (
      <li key={n.id}>
        <Box node={n} me={me} open={open} depth={depth} onToggle={() => !query && toggle(n.id)} onEdit={onEdit} />
        {n.kids.length > 0 && open && <ul>{n.kids.map((k) => render(k, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <div>
      <div className="flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:items-center">
        <div className="group flex min-h-11 flex-1 items-center gap-2.5 rounded-full border border-line bg-ground px-3.5 shadow-xs transition-all duration-150 hover:border-field focus-within:border-brand focus-within:bg-card focus-within:ring-4 focus-within:ring-brand/12">
          <Search className="size-4.5 shrink-0 text-muted-foreground group-focus-within:text-brand" aria-hidden />
          <input aria-label="Search the org chart" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people, brands or sub-brands"
            className="min-w-0 flex-1 bg-transparent outline-none! placeholder:text-muted-foreground/70" />
        </div>
        <div className="flex items-center gap-2" role="group" aria-label="Zoom">
          <button type="button" className="btn btn-secondary btn-icon" aria-label="Zoom out" onClick={() => zoomBy(-0.1)}><Minus className="size-4" /></button>
          <span className="w-12 text-center text-sm font-semibold tabular-nums" aria-live="polite">{Math.round(zoom * 100)}%</span>
          <button type="button" className="btn btn-secondary btn-icon" aria-label="Zoom in" onClick={() => zoomBy(0.1)}><Plus className="size-4" /></button>
          <button type="button" className="btn btn-secondary" aria-pressed={auto} onClick={() => setAuto(true)}><Maximize2 className="size-4" aria-hidden />Fit</button>
        </div>
      </div>

      {!root ? <EmptyState title={query ? "No matches" : "No team yet"} text={query ? "Try a different name, brand or role." : "Add a user to start building the chart."} /> : (
        <div ref={scroller} tabIndex={0} role="region" aria-label="Organisation chart. Scroll to pan, Ctrl or Cmd plus scroll to zoom" className="table-scroll flex h-[min(75vh,52rem)] min-h-[26rem] overflow-auto bg-ground/50">
          {/* The wrapper takes the scaled size so scrolling matches what is drawn; the chart inside is scaled with a transform. */}
          <div className="m-6 flex-none" style={{ width: nat.w * zoom || undefined, height: nat.h * zoom || undefined, marginInline: "auto" }}>
            <div ref={inner} className="org w-max origin-top-left" style={{ transform: `scale(${zoom})` }}>
              <ul>{render(root, 0)}</ul>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-4 py-3 text-xs text-muted-foreground" aria-label="Legend">
        {(Object.keys(RING) as Role[]).map((r) => <span key={r} className="inline-flex items-center gap-1.5"><span className={cn("size-2.5 rounded-full", DOT[r])} aria-hidden />{ROLE_LABEL[r]}</span>)}
        <span className="ml-auto hidden sm:inline">Click a person to edit. Click the arrow under a box to fold its branch.</span>
      </div>
    </div>
  );
}

function Box({ node: n, me, open, depth, onToggle, onEdit }: { node: CNode; me: User | null; open: boolean; depth: number; onToggle(): void; onEdit(u: User): void }) {
  const u = n.user;
  const hasKids = n.kids.length > 0;
  const head = (
    <>
      {u && <span className={cn("grid size-16 place-items-center rounded-full bg-tint font-display text-lg font-extrabold text-deep ring-[3px] ring-offset-2 ring-offset-ground", RING[u.role])}>{initials(u.full_name)}</span>}
      {n.kind === "platform" && <img src="/brand/ssa-mark.png" alt="" className="size-16 rounded-full bg-white object-contain p-2 ring-[3px] ring-ink ring-offset-2 ring-offset-ground" />}
      {n.kind === "brand" && <BrandMark name={n.label} logoUrl={n.brand?.logo_url} bg={n.brand?.logo_bg} className="size-16 rounded-full text-lg ring-[3px] ring-brand ring-offset-2 ring-offset-ground" />}
      {n.kind === "sub" && (n.subBrand?.logo_url
        ? <BrandMark name={n.label} logoUrl={n.subBrand.logo_url} bg={n.subBrand.logo_bg} className="size-16 rounded-full text-lg ring-[3px] ring-blush ring-offset-2 ring-offset-ground" />
        : <span className="grid size-16 place-items-center rounded-full bg-card text-deep ring-[3px] ring-blush ring-offset-2 ring-offset-ground"><Layers className="size-7" /></span>)}
      {n.kind === "group" && <span className="grid size-16 place-items-center rounded-full bg-card text-muted-foreground ring-[3px] ring-line ring-offset-2 ring-offset-ground"><Users className="size-7" /></span>}
    </>
  );
  return (
    <div className={cn("flex w-48 flex-col items-center text-center", n.inactive && "opacity-55")}>
      {u ? (
        <button type="button" onClick={() => onEdit(u)} aria-label={`Edit ${u.full_name}, ${ROLE_LABEL[u.role]}`} className="cursor-pointer rounded-full transition-transform hover:scale-105">{head}</button>
      ) : <div>{head}</div>}

      <p className={cn("mt-2.5 max-w-full truncate", u ? "font-semibold" : "font-display font-bold", depth === 0 && "text-lg")} title={n.label}>
        {n.label}{u && me?.id === u.id && <span className="ml-1 text-xs font-medium text-muted-foreground">(you)</span>}
      </p>
      {n.sub && <p className="max-w-full truncate text-xs text-muted-foreground">{n.sub}</p>}
      {u && <a href={`mailto:${u.email}`} className="max-w-full truncate text-xs text-brand hover:underline" title={u.email}>{u.email}</a>}
      {n.desc && <p className="mt-1 line-clamp-2 max-w-full text-xs text-muted-foreground" title={n.desc}>{n.desc}</p>}
      {n.stats.length > 0 && <p className="mt-1 text-xs font-semibold text-ink tabular-nums">{n.stats.join(" · ")}</p>}
      {n.inactive && <p className="text-xs font-semibold text-danger">Inactive</p>}

      {n.chips.length > 0 && (
        <div role="list" className="mt-2 flex w-full flex-col gap-1" aria-label={`Leads of ${n.label}`}>
          {n.chips.map((c) => (
            <div role="listitem" key={c.id}>
              <button type="button" onClick={() => onEdit(c)} aria-label={`Edit ${c.full_name}, ${ROLE_LABEL[c.role]}`}
                className="flex w-full cursor-pointer items-center gap-2 rounded-full border border-line bg-card py-1 pr-3 pl-1 text-left transition-colors hover:border-blush hover:bg-tint/50">
                <span className={cn("grid size-7 shrink-0 place-items-center rounded-full bg-tint font-display text-[0.6875rem] font-bold text-deep ring-2", RING[c.role], !c.is_active && "opacity-50")}>{initials(c.full_name)}</span>
                <span className="min-w-0 leading-tight"><span className="block truncate text-xs font-semibold">{c.full_name}</span><span className="block truncate text-[0.6875rem] text-muted-foreground">{ROLE_LABEL[c.role]}</span></span>
              </button>
            </div>
          ))}
        </div>
      )}

      {hasKids && (
        <button type="button" onClick={onToggle} aria-expanded={open} aria-label={`${open ? "Fold" : "Unfold"} ${n.label}`}
          className="mt-2 inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border border-line bg-card px-2.5 text-xs font-semibold text-muted-foreground tabular-nums transition-colors hover:border-blush hover:text-deep">
          {n.people} {n.people === 1 ? "person" : "people"}
          <ChevronDown className={cn("size-3.5 transition-transform", !open && "-rotate-90")} aria-hidden />
        </button>
      )}
    </div>
  );
}
