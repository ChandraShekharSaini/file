import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Mail, Network, Pencil, Plus, Table2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, Checkbox, Dialog, EmptyState, Field, Input, PageHeader, Combobox, RowActions, StatusBadge, Switch, Table, TableSkeleton, Td, Th, useToast, Alert, Loader } from "../../components/ui";
import { api, ApiError, get } from "../../lib/api";
import { storeNames, toOptions } from "../../lib/lead-options";
import { ROLE_LABEL, ROLES, atLeast, creatableRoles } from "../../lib/roles";
import { cn, initials } from "../../lib/utils";
import type { AdminSubBrand, Brand, Role, User } from "../../types/api";
import { useAuth } from "../auth/AuthContext";
import { TeamChart } from "./TeamChart";

const DESCRIPTION: Record<Role, string> = {
  super_admin: "Everyone on the platform: admins run brands, sub brand admins own sub-brands, managers (sales) take the leads.",
  admin: "You, and the sub brand admins and managers of the brands you run.",
  sub_brand_admin: "You, and the managers of the sub-brands you own.",
  manager: "Managers don't manage the team.",
};

export default function Team() {
  const qc = useQueryClient(); const toast = useToast(); const { user: me } = useAuth();
  const [role, setRole] = useState<Role | "">("");
  // The tree shows the whole scope you can see: platform > brand > sub-brand > people.
  const [view, setView] = useState<"chart" | "table">("chart");
  const [editing, setEditing] = useState<User | "new" | null>(null);
  const [blocked, setBlocked] = useState<{ user: User; subs: string[] } | null>(null);
  const users = useQuery({ queryKey: ["users", "all", role], queryFn: () => get<User[]>("/users", { role: role || undefined }) });
  // The tree always needs everyone in scope, regardless of the table's role filter.
  const allUsers = useQuery({ queryKey: ["users", "all", ""], queryFn: () => get<User[]>("/users") });
  const subs = useQuery({ queryKey: ["sub-brands", "admin"], queryFn: () => get<AdminSubBrand[]>("/sub-brands") });
  const brands = useQuery({ queryKey: ["brands"], queryFn: () => get<Brand[]>("/brands") });
  const brandName = (id: string | null) => brands.data?.find((b) => b.id === id)?.name;
  const managed = (id: string) => subs.data?.filter((s) => s.assignee.id === id) ?? [];
  const filterRoles = ROLES.filter((r) => me && (r === me.role || (r === "super_admin" ? me.role === "super_admin" : creatableRoles(me).includes(r))));

  const toggle = useMutation({
    mutationFn: (u: User) => api.patch(`/users/${u.id}/status`, { is_active: !u.is_active }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["users"] }); qc.invalidateQueries({ queryKey: ["sub-brands"] }); toast.success("Status updated"); },
    onError: (e: unknown, u) => {
      const err = e as ApiError;
      const subsList = (err.details as { sub_brands?: string[] } | undefined)?.sub_brands;
      if (err.status === 409 && subsList?.length) setBlocked({ user: u, subs: subsList });
      else toast.error((e as Error).message);
    },
  });

  /** Where the user sits in the hierarchy, in words. */
  const placement = (u: User) => {
    if (u.role === "super_admin") return <span className="text-muted-foreground">Whole platform</span>;
    if (u.role === "admin") {
      const names = u.brand_ids.map(brandName).filter(Boolean) as string[];
      return names.length ? <div className="flex flex-wrap gap-2">{names.map((n) => <Badge key={n} tone="info">{n}</Badge>)}</div> : <span className="text-muted-foreground">No brands</span>;
    }
    if (u.role === "sub_brand_admin") {
      const a = managed(u.id);
      return (
        <div className="space-y-1">
          {brandName(u.brand_id) && <p className="text-xs text-muted-foreground">{brandName(u.brand_id)}</p>}
          {a.length ? <div className="flex flex-wrap gap-2">{a.map((s) => <Badge key={s.id} tone="success">{s.name}</Badge>)}</div> : <span className="text-muted-foreground">No sub-brands yet</span>}
        </div>
      );
    }
    const sb = subs.data?.find((s) => s.id === u.sub_brand_id);
    return sb ? <div><p className="text-xs text-muted-foreground">{sb.brand.name} · {u.store ? `${u.store} store` : <span className="font-semibold text-danger">No store set</span>}</p><Badge tone="success">{sb.name}</Badge></div> : <span className="text-muted-foreground">No sub-brand</span>;
  };

  return (
    <>
      <PageHeader title="Team" description={me ? DESCRIPTION[me.role] : ""}
        action={<Button onClick={() => setEditing("new")}><Plus className="size-4" />New user</Button>} />
      <div data-tour="team-view" className="grid w-fit grid-flow-col gap-1 rounded-full border border-line bg-ground p-1" role="group" aria-label="Team view">
        {([["chart", "Chart", Network], ["table", "Table", Table2]] as const).map(([v, label, Icon]) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
            className={cn("inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors",
              view === v ? "bg-card font-semibold text-deep shadow-sm" : "text-muted-foreground hover:text-ink")}><Icon className="size-4" aria-hidden />{label}</button>
        ))}
      </div>

      {view === "chart" && <Card className="overflow-hidden">
        {allUsers.isLoading || brands.isLoading || subs.isLoading
          ? <div className="grid place-items-center py-16"><Loader size="lg" label="Loading team" /></div>
          : <TeamChart users={allUsers.data ?? []} brands={brands.data ?? []} subs={subs.data ?? []} me={me} onEdit={setEditing} />}
      </Card>}

      <Card className={view === "table" ? undefined : "hidden"}>
        {filterRoles.length > 1 && (
          <div className="flex items-center gap-2 border-b border-line p-4">
            <Combobox ariaLabel="Filter by role" value={role} onChange={(v) => setRole(v as Role | "")} allLabel="All roles"
              options={filterRoles.map((r) => ({ value: r, label: ROLE_LABEL[r] }))} />
          </div>
        )}
        <Table label="Team" min="48rem" busy={users.isFetching && !users.isLoading}>
          <thead><tr><Th>User</Th><Th>Role</Th><Th>Brand / sub-brand</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
          {users.isLoading ? <TableSkeleton cols={5} /> : (
            <tbody>
              {users.data?.map((u) => (
                <tr key={u.id}>
                  <Td><div className="flex items-center gap-3">
                    <span className="grid size-9 place-items-center rounded-full bg-tint font-display text-xs font-bold text-deep">{initials(u.full_name)}</span>
                    <div><p className="font-medium">{u.full_name}</p><p className="text-xs text-muted-foreground">{u.email}</p></div></div></Td>
                  <Td><Badge tone={u.role === "manager" ? "neutral" : "info"}>{ROLE_LABEL[u.role]}</Badge></Td>
                  <Td>{placement(u)}</Td>
                  <Td><div className="flex items-center gap-3"><Switch checked={u.is_active} label={`${u.is_active ? "Deactivate" : "Activate"} ${u.full_name}`} onChange={() => toggle.mutate(u)} disabled={toggle.isPending || u.id === me?.id} loading={toggle.isPending && toggle.variables?.id === u.id} /><StatusBadge active={u.is_active} /></div></Td>
                  <Td className="w-16 text-right"><RowActions label={`Actions for ${u.full_name}`} items={[
                    { label: "Edit user", icon: Pencil, onSelect: () => setEditing(u) },
                    { label: "Email user", icon: Mail, href: `mailto:${u.email}` },
                    { label: "Copy email", icon: Copy, onSelect: () => { void navigator.clipboard?.writeText(u.email); toast.success("Email copied"); } },
                  ]} /></Td>
                </tr>
              ))}
            </tbody>
          )}
        </Table>
        {users.data?.length === 0 && <EmptyState title="No users found" />}
      </Card>

      {editing && me && <UserDialog me={me} target={editing} brands={brands.data ?? []} subBrands={subs.data ?? []} onClose={() => setEditing(null)} />}
      <Dialog open={!!blocked} onClose={() => setBlocked(null)} title="Reassign sub-brands first">
        <div className="space-y-4">
          <Alert tone="warning"><b>{blocked?.user.full_name}</b> is the owner of active sub-brands. Deactivating them would stop those sub-brands accepting check-ins.</Alert>
          <ul className="list-inside list-disc text-sm">{blocked?.subs.map((s) => <li key={s}>{s}</li>)}</ul>
          {atLeast(me, "admin") && <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setBlocked(null)}>Cancel</Button><Link to="/sub-brands" className="btn btn-primary">Go to sub-brands</Link></div>}
        </div>
      </Dialog>
    </>
  );
}

type Form = { full_name: string; email: string; role: Role; password: string; brand_ids: string[]; brand_id: string; sub_brand_id: string; store: string };

function UserDialog({ me, target, brands, subBrands, onClose }: { me: User; target: User | "new"; brands: Brand[]; subBrands: AdminSubBrand[]; onClose(): void }) {
  const qc = useQueryClient(); const toast = useToast();
  const u = target === "new" ? null : target;
  const allowed = creatableRoles(me);
  const activeBrands = brands.filter((b) => b.is_active);
  const [f, setF] = useState<Form>({
    full_name: u?.full_name ?? "", email: u?.email ?? "", password: "",
    role: u?.role ?? allowed[allowed.length - 1],
    brand_ids: u?.brand_ids ?? [], sub_brand_id: u?.sub_brand_id ?? "", store: u?.store ?? "",
    // A single brand is the only sensible choice, so don't make people pick it.
    brand_id: u?.brand_id ?? (activeBrands.length === 1 ? activeBrands[0].id : ""),
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const set = (k: "full_name" | "email" | "password") => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const needsBrands = f.role === "admin", needsBrand = f.role === "sub_brand_admin", needsSub = f.role === "manager";
  const placementOk = needsBrands ? f.brand_ids.length > 0 : needsBrand ? !!f.brand_id : needsSub ? !!f.sub_brand_id && !!f.store : true;
  const toggleBrand = (id: string) => setF({ ...f, brand_ids: f.brand_ids.includes(id) ? f.brand_ids.filter((x) => x !== id) : [...f.brand_ids, id] });
  // Editing yourself never touches placement (the API rejects it), so leave those fields out.
  const editsSelf = u?.id === me.id;

  const save = useMutation({
    mutationFn: async () => {
      const placement = editsSelf ? {} : needsBrands ? { brand_ids: f.brand_ids } : needsBrand ? { brand_id: f.brand_id } : needsSub ? { sub_brand_id: f.sub_brand_id, store: f.store } : {};
      const common: Record<string, unknown> = { full_name: f.full_name, email: f.email, password: f.password || undefined, ...placement };
      if (u) await api.patch(`/users/${u.id}`, common);
      else await api.post("/users", { ...common, role: f.role });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["users"] }); qc.invalidateQueries({ queryKey: ["brands"] }); toast.success(u ? "User updated" : "User created"); onClose(); },
    onError: (e: ApiError) => setErrs(Object.keys(e.fields).length ? e.fields : { form: e.message }),
  });

  return (
    <Dialog open onClose={onClose} title={u ? "Edit user" : "New user"}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setErrs({}); save.mutate(); }}>
        <Input label="Full name" value={f.full_name} onChange={set("full_name")} required autoFocus error={errs.full_name} />
        <Input label="Email" type="email" value={f.email} onChange={set("email")} required error={errs.email} />
        {u ? <Field htmlFor="user-role" label="Role" hint="A role can't be changed. Create a new account to move someone up or down."><p id="user-role" className="text-sm font-medium">{ROLE_LABEL[u.role]}</p></Field> : (
          <Combobox label="Role" value={f.role} onChange={(v) => setF({ ...f, role: v as Role, brand_ids: [], sub_brand_id: "" })}
            options={allowed.map((r) => ({ value: r, label: ROLE_LABEL[r] }))} />
        )}

        {!editsSelf && needsBrands && (
          <Field htmlFor="user-brands" label="Brands this admin runs" error={errs.brand_ids} hint="They manage these brands, their sub-brands, and the people in them.">
            <div id="user-brands" role="group" className="max-h-44 space-y-1 overflow-auto rounded-xl border p-2">
              {activeBrands.map((b) => (
                <label key={b.id} className="flex cursor-pointer items-center gap-3 rounded-ctl px-2 py-2 text-sm">
                  <Checkbox checked={f.brand_ids.includes(b.id)} onCheckedChange={() => toggleBrand(b.id)} />{b.name}
                </label>
              ))}
              {activeBrands.length === 0 && <p className="px-2 py-2 text-sm text-muted-foreground">Create a brand first.</p>}
            </div>
          </Field>
        )}
        {!editsSelf && needsBrand && (
          <Combobox label="Brand" value={f.brand_id} onChange={(v) => setF({ ...f, brand_id: v })} placeholder="Select a brand…" required error={errs.brand_id}
            hint="Sub brand admins can only own sub-brands of this brand."
            options={activeBrands.map((b) => ({ value: b.id, label: b.name }))} />
        )}
        {!editsSelf && needsSub && (
          <Combobox label="Sub-brand" value={f.sub_brand_id} onChange={(v) => setF({ ...f, sub_brand_id: v, store: "" })} placeholder="Select a sub-brand…" required error={errs.sub_brand_id}
            hint="Managers see the check-ins assigned to them and receive new ones for this sub-brand."
            options={subBrands.filter((s) => s.is_active || s.id === u?.sub_brand_id).map((s) => ({ value: s.id, label: `${s.brand.name} · ${s.name}` }))} />
        )}
        {!editsSelf && needsSub && (
          <Combobox label="Store" value={f.store} onChange={(v) => setF({ ...f, store: v })} placeholder="Select a store…" required error={errs.store}
            hint="They are given this store's walk-ins." disabled={!f.sub_brand_id}
            options={toOptions(storeNames(subBrands.filter((s) => s.id === f.sub_brand_id)))} />
        )}

        <Input label={u ? "New password" : "Password"} type="password" autoComplete="new-password" value={f.password} onChange={set("password")} required={!u} minLength={10}
          hint={u ? "Leave blank to keep the current password." : "At least 10 characters."} error={errs.password} />
        {errs.form && <Alert tone="error">{errs.form}</Alert>}
        <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>Cancel</Button><Button type="submit" loading={save.isPending} disabled={!placementOk && !editsSelf}>Save</Button></div>
      </form>
    </Dialog>
  );
}
