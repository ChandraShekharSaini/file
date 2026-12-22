import { ROLE_LABEL, ROLE_RANK } from "../../lib/roles";
import type { AdminSubBrand, Brand, User } from "../../types/api";

export type Kind = "platform" | "brand" | "sub" | "group" | "user";
export interface TNode {
  id: string; kind: Kind; label: string; hint?: string; inactive?: boolean;
  user?: User; brand?: Brand; sub?: AdminSubBrand; children: TNode[];
}

const byRole = (a: User, b: User) => ROLE_RANK[b.role] - ROLE_RANK[a.role] || a.full_name.localeCompare(b.full_name);
const person = (u: User): TNode => ({ id: `u:${u.id}`, kind: "user", label: u.full_name, hint: u.email, inactive: !u.is_active, user: u, children: [] });

/** Platform > brand > (admins, sub-brand > (sub brand admin, managers)). */
export function buildTree(users: User[], brands: Brand[], subs: AdminSubBrand[]): TNode[] {
  const roots: TNode[] = [];
  const supers = users.filter((u) => u.role === "super_admin").sort(byRole);
  if (supers.length) roots.push({ id: "platform", kind: "platform", label: "Platform", hint: "Super admins", children: supers.map(person) });

  for (const b of [...brands].sort((x, y) => x.name.localeCompare(y.name))) {
    const admins = users.filter((u) => u.role === "admin" && u.brand_ids.includes(b.id)).sort(byRole);
    const brandSubs = subs.filter((s) => s.brand.id === b.id).sort((x, y) => x.name.localeCompare(y.name));
    const subNodes: TNode[] = brandSubs.map((s) => {
      const owners = users.filter((u) => u.role === "sub_brand_admin" && s.assignee.id === u.id);
      const staff = users.filter((u) => u.role === "manager" && u.sub_brand_id === s.id);
      return { id: `s:${s.id}`, kind: "sub", label: s.name, hint: s.is_active ? undefined : "Inactive", inactive: !s.is_active, sub: s,
        children: [...owners.sort(byRole), ...staff.sort(byRole)].map(person) };
    });
    // Sub brand admins that own no sub-brand yet sit directly under the brand.
    const ownerIds = new Set(brandSubs.map((s) => s.assignee.id));
    const loose = users.filter((u) => u.role === "sub_brand_admin" && u.brand_id === b.id && !ownerIds.has(u.id)).sort(byRole);
    roots.push({ id: `b:${b.id}`, kind: "brand", label: b.name, inactive: !b.is_active, brand: b,
      children: [...admins.map(person), ...loose.map(person), ...subNodes] });
  }

  // People who don't resolve into any branch above (e.g. outside the visible brands).
  const placed = new Set<string>();
  const walk = (n: TNode) => { if (n.user) placed.add(n.user.id); n.children.forEach(walk); };
  roots.forEach(walk);
  const rest = users.filter((u) => !placed.has(u.id)).sort(byRole);
  if (rest.length) roots.push({ id: "unplaced", kind: "group", label: "Not placed yet", hint: "No brand or sub-brand", children: rest.map(person) });
  return roots;
}

export const countPeople = (n: TNode): number => (n.user ? 1 : 0) + n.children.reduce((t, c) => t + countPeople(c), 0);
export const matches = (n: TNode, q: string) => `${n.label} ${n.hint ?? ""} ${n.user ? ROLE_LABEL[n.user.role] : ""}`.toLowerCase().includes(q);
/** Keeps a node when it or anything beneath it matches; a matching branch keeps its whole subtree. */
export function filter(nodes: TNode[], q: string): TNode[] {
  return nodes.flatMap((n) => {
    if (matches(n, q)) return [n.user ? n : { ...n, children: n.children }];
    const kids = filter(n.children, q);
    return kids.length ? [{ ...n, children: kids }] : [];
  });
}
export const allIds = (nodes: TNode[]): string[] => nodes.flatMap((n) => n.children.length ? [n.id, ...allIds(n.children)] : []);

