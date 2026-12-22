import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Pencil, Plus, Power } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge, Button, Card, BrandMark, EmptyState, PageHeader, RowActions, StatusBadge, Switch, Table, TableSkeleton, Td, Th, useToast } from "../../components/ui";
import { api, ApiError, get } from "../../lib/api";
import { cn, initials } from "../../lib/utils";
import type { AdminSubBrand, Brand } from "../../types/api";
import { useAuth } from "../auth/AuthContext";
import { BrandDialog } from "./BrandDialog";

export default function Brands() {
  const qc = useQueryClient(); const toast = useToast(); const nav = useNavigate();
  // Admins edit the brands they run; creating a brand or switching it on/off is a super admin job.
  const isSuper = useAuth().user?.role === "super_admin";
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Brand | null>(null);
  const brands = useQuery({ queryKey: ["brands"], queryFn: () => get<Brand[]>("/brands") });
  const subs = useQuery({ queryKey: ["sub-brands", "admin"], queryFn: () => get<AdminSubBrand[]>("/sub-brands") });
  const toggle = useMutation({
    mutationFn: (b: Brand) => api.patch(`/brands/${b.id}/status`, { is_active: !b.is_active }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["brands"] }); qc.invalidateQueries({ queryKey: ["sub-brands"] }); toast.success("Brand updated"); },
    onError: (e: ApiError) => toast.error(e.message),
  });
  const subsOf = (id: string) => subs.data?.filter((s) => s.brand.id === id) ?? [];
  const open = (b: Brand) => nav(`/brands/${b.id}`);

  return (
    <>
      <PageHeader title="Brands" description={isSuper ? "Main brands and the admins who run them. Open a brand for its sub-brands and admins." : "The brands you manage. Open one for details."}
        action={isSuper ? <Button onClick={() => setCreating(true)}><Plus className="size-4" />New brand</Button> : undefined} />
      <Card className="overflow-hidden">
        <Table label="Brands" min="52rem">
          <thead><tr><Th>Brand</Th><Th>Admins</Th><Th>Sub-brands</Th><Th>Check-ins</Th><Th>Status</Th><Th><span className="sr-only">Open</span></Th></tr></thead>
          {brands.isLoading ? <TableSkeleton cols={6} rows={3} /> : (
            <tbody>
              {brands.data?.map((b) => {
                const s = subsOf(b.id);
                return (
                  <tr key={b.id} tabIndex={0} aria-label={`Open ${b.name}`}
                    className="group cursor-pointer"
                    onClick={() => open(b)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) open(b); }}>
                    <Td><div className="flex items-center gap-3">
                      <BrandMark name={b.name} logoUrl={b.logo_url} bg={b.logo_bg} className="size-10 text-sm" />
                      <div className="min-w-0"><p className="font-semibold text-ink">{b.name}</p>
                        {b.description && <p className="max-w-64 truncate text-xs text-muted-foreground">{b.description}</p>}</div></div></Td>
                    <Td>{b.admins.length ? (
                      <div className="flex items-center gap-3">
                        <span className="flex -space-x-2" aria-hidden>{b.admins.slice(0, 3).map((a) => (
                          <span key={a.id} className={cn("grid size-8 place-items-center rounded-full bg-tint font-display text-xs font-bold text-deep ring-2 ring-card", !a.is_active && "opacity-50")}>{initials(a.full_name)}</span>))}</span>
                        <span className="text-sm">{b.admins.length === 1 ? b.admins[0]!.full_name : `${b.admins.length} admins`}</span>
                      </div>) : <span className="text-muted-foreground">None</span>}</Td>
                    <Td>{s.length ? <div className="flex items-center gap-2">{s.slice(0, 2).map((x) => <Badge key={x.id}>{x.name}</Badge>)}{s.length > 2 && <span className="text-xs text-muted-foreground">+{s.length - 2}</span>}</div> : <span className="text-muted-foreground">None</span>}</Td>
                    <Td className="tabular-nums font-medium">{s.reduce((a, x) => a + x.lead_count, 0).toLocaleString()}</Td>
                    <Td><div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                      {isSuper && <Switch checked={b.is_active} label={`${b.is_active ? "Deactivate" : "Activate"} ${b.name}`} onChange={() => toggle.mutate(b)} disabled={toggle.isPending} loading={toggle.isPending && toggle.variables?.id === b.id} />}
                      <StatusBadge active={b.is_active} /></div></Td>
                    <Td className="w-16 text-right"><RowActions label={`Actions for ${b.name}`} items={[
                      { label: "View details", icon: Eye, onSelect: () => open(b) },
                      { label: "Edit brand", icon: Pencil, onSelect: () => setEditing(b) },
                      ...(isSuper ? ["separator" as const, { label: b.is_active ? "Deactivate" : "Activate", icon: Power, tone: b.is_active ? "danger" as const : undefined, onSelect: () => toggle.mutate(b) }] : []),
                    ]} /></Td>
                  </tr>
                );
              })}
            </tbody>
          )}
        </Table>
        {brands.isError && <EmptyState title="Couldn't load brands" text={(brands.error as Error).message} action={<Button onClick={() => brands.refetch()}>Retry</Button>} />}
        {brands.data?.length === 0 && <EmptyState title="No brands yet" action={isSuper ? <Button onClick={() => setCreating(true)}>Create a brand</Button> : undefined} text={isSuper ? undefined : "Ask a super admin to assign you to a brand."} />}
      </Card>
      <BrandDialog target={creating ? "new" : editing} onClose={() => { setCreating(false); setEditing(null); }} />
    </>
  );
}
