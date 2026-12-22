import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Layers, Pencil } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Badge, BrandMark, Button, Card, CardHeader, EmptyState, RowActions, Skeleton, StatusBadge, Switch, Table, Td, Th, useToast } from "../../components/ui";
import { api, ApiError, get } from "../../lib/api";
import { atLeast } from "../../lib/roles";
import { cn, initials } from "../../lib/utils";
import type { AdminSubBrand, Brand } from "../../types/api";
import { useAuth } from "../auth/AuthContext";
import { PlanCard } from "../plan/PlanCard";
import { BrandDialog } from "./BrandDialog";

/** One brand in full: identity, totals, its sub-brands (each opens the sub-brands page) and the admins who run it. */
export default function BrandDetail() {
  const { id } = useParams();
  const qc = useQueryClient(); const toast = useToast(); const nav = useNavigate();
  const { user } = useAuth();
  const isSuper = user?.role === "super_admin";
  const [editing, setEditing] = useState(false);
  const brands = useQuery({ queryKey: ["brands"], queryFn: () => get<Brand[]>("/brands") });
  const subs = useQuery({ queryKey: ["sub-brands", "admin"], queryFn: () => get<AdminSubBrand[]>("/sub-brands") });
  const toggle = useMutation({
    mutationFn: (b: Brand) => api.patch(`/brands/${b.id}/status`, { is_active: !b.is_active }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["brands"] }); qc.invalidateQueries({ queryKey: ["sub-brands"] }); toast.success("Brand updated"); },
    onError: (e: ApiError) => toast.error(e.message),
  });

  const back = <Link to="/brands" className="btn btn-ghost -ml-2 self-start"><ArrowLeft className="size-4" aria-hidden />All brands</Link>;

  if (brands.isLoading) return <><div>{back}</div><Card className="space-y-4 p-card"><Skeleton className="h-14 w-72" /><Skeleton className="h-20 w-full" /><Skeleton className="h-40 w-full" /></Card></>;
  const b = brands.data?.find((x) => x.id === id);
  if (!b) return <><div>{back}</div><Card><EmptyState title="Brand not found" text="It may have been removed, or you don't have access to it." action={<Button onClick={() => nav("/brands")}>Back to brands</Button>} /></Card></>;

  const s = subs.data?.filter((x) => x.brand.id === b.id) ?? [];
  const total = s.reduce((a, x) => a + x.lead_count, 0);
  const max = Math.max(1, ...s.map((x) => x.lead_count));
  const activeSubs = s.filter((x) => x.usable).length;
  const stats: [string, string][] = [
    ["Sub-brands", String(s.length)], ["Taking check-ins", `${activeSubs} of ${s.length}`], ["Check-ins", total.toLocaleString()], ["Admins", String(b.admins.length)],
  ];

  return (
    <>
      <div>{back}</div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start gap-4 p-card">
          <BrandMark name={b.name} logoUrl={b.logo_url} bg={b.logo_bg} className="size-16 rounded-2xl text-2xl" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3"><h1>{b.name}</h1><StatusBadge active={b.is_active} /></div>
            <p className="mt-1 max-w-prose text-sm text-muted-foreground">{b.description || "No description yet."}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {isSuper && (
              <label className="inline-flex min-h-11 items-center gap-3 text-sm font-medium">
                {b.is_active ? "Active" : "Inactive"}
                <Switch checked={b.is_active} label={`${b.is_active ? "Deactivate" : "Activate"} ${b.name}`} onChange={() => toggle.mutate(b)} disabled={toggle.isPending} loading={toggle.isPending && toggle.variables?.id === b.id} />
              </label>
            )}
            {atLeast(user, "admin") && <Button variant="outline" size="sm" onClick={() => setEditing(true)}><Pencil className="size-4" />Edit</Button>}
          </div>
        </div>
        {!b.is_active && <p className="border-t border-line bg-tint px-4 py-3 text-sm text-deep sm:px-6">This brand is inactive, so none of its sub-brands accept new check-ins.</p>}
        <dl className="grid grid-cols-2 border-t border-line bg-ground/60 lg:grid-cols-4 [&>*]:border-b [&>*]:border-line lg:[&>*]:border-b-0 [&>*:not(:nth-child(2n))]:border-r lg:[&>*:not(:last-child)]:border-r">
          {stats.map(([k, v]) => (
            <div key={k} className="px-4 py-4 sm:px-6">
              <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{k}</dt>
              <dd className="mt-1 font-display text-2xl font-extrabold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <PlanCard brand={b} />

      <div className="grid items-start gap-(--page-gap) xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Card className="min-w-0 overflow-hidden">
          <CardHeader title="Sub-brands" description="Click one to manage it" action={<Link to="/sub-brands" className="btn btn-secondary btn-sm">Open sub-brands</Link>} />
          {subs.isLoading ? <div className="p-4"><Skeleton className="h-32 w-full" /></div> : s.length === 0 ? (
            <EmptyState title="No sub-brands yet" text="Create one on the Sub-brands page and assign an owner." />
          ) : (
            <Table label={`${b.name} sub-brands`} min="40rem">
              <thead><tr><Th>Sub-brand</Th><Th>Owner</Th><Th>Check-ins</Th><Th>Status</Th><Th><span className="sr-only">Open</span></Th></tr></thead>
              <tbody>
                {s.map((x) => (
                  <tr key={x.id} tabIndex={0} aria-label={`Open ${x.name}`} onClick={() => nav(`/sub-brands/${x.id}`)} onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && nav(`/sub-brands/${x.id}`)}
                    className="group cursor-pointer">
                    <Td><p className="font-semibold text-ink">{x.name}</p>{x.description && <p className="max-w-64 truncate text-xs text-muted-foreground">{x.description}</p>}</Td>
                    <Td><span className="inline-flex items-center gap-2"><span className="grid size-8 place-items-center rounded-full bg-tint font-display text-xs font-bold text-deep" aria-hidden>{initials(x.assignee.full_name)}</span>
                      <span className={cn(!x.assignee.is_active && "text-muted-foreground line-through")}>{x.assignee.full_name}</span></span></Td>
                    <Td><div className="flex min-w-32 items-center gap-3"><b className="w-10 tabular-nums">{x.lead_count.toLocaleString()}</b>
                      <div className="h-2 flex-1 rounded-full bg-ground" role="presentation"><div className="h-2 rounded-full bg-brand" style={{ width: `${(x.lead_count / max) * 100}%` }} /></div></div></Td>
                    <Td>{x.usable ? <StatusBadge active /> : <Badge tone={x.is_active ? "danger" : "neutral"}>{x.is_active ? "Unavailable" : "Inactive"}</Badge>}</Td>
                    <Td className="w-16 text-right"><RowActions label={`Actions for ${x.name}`} items={[
                      { label: "View and edit", icon: Layers, onSelect: () => nav(`/sub-brands/${x.id}`) },
                    ]} /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>

        <Card>
          <CardHeader title="Admins" description={`${b.admins.length} running this brand`} />
          {b.admins.length === 0 ? <EmptyState title="No admin assigned" /> : (
            <ul className="divide-y divide-line">
              {b.admins.map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-4 py-3 sm:px-6">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-tint font-display text-sm font-bold text-deep" aria-hidden>{initials(a.full_name)}</span>
                  <span className={cn("min-w-0 flex-1 truncate font-medium", !a.is_active && "text-muted-foreground line-through")}>{a.full_name}</span>
                  {!a.is_active && <Badge>Inactive</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <BrandDialog target={editing ? b : null} onClose={() => setEditing(false)} />
    </>
  );
}
