import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Card, CardHeader, Dialog, Input, Skeleton, useToast } from "../../components/ui";
import { api, ApiError, get } from "../../lib/api";
import { cn } from "../../lib/utils";
import type { Brand, BrandPlan, PlanLimits } from "../../types/api";
import { useAuth } from "../auth/AuthContext";
import { ContactSales } from "./ContactSales";

/** What a brand has used of its plan. Super admins can change the numbers after a sale. */
export function PlanCard({ brand }: { brand: Brand }) {
  const isSuper = useAuth().user?.role === "super_admin";
  const [editing, setEditing] = useState(false);
  const plan = useQuery({ queryKey: ["brands", brand.id, "plan"], queryFn: () => get<BrandPlan>(`/brands/${brand.id}/plan`), refetchOnMount: "always" });
  const p = plan.data;
  return (
    <Card>
      <CardHeader title={`${brand.name} plan`} description="How much of your plan is in use"
        action={isSuper && p ? <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>Change limits</Button> : undefined} />
      {plan.isError ? <p className="p-card text-sm text-danger" role="alert">{(plan.error as Error).message}</p>
        : !p ? <div className="p-card"><Skeleton className="h-28 w-full" /></div> : (
          <div className="space-y-4 p-card">
            <Meter label="Sub-brands" used={p.sub_brands_used} limit={p.limits.sub_brands} />
            <Meter label="Store locations" used={p.stores.length} limit={p.limits.stores} />
            {p.stores.map((s) => <Meter key={s.name} label={`Managers in ${s.name}`} used={s.people} limit={p.limits.people_per_store} />)}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <p className="text-sm text-muted-foreground">Need more than this?</p>
              <ContactSales email={p.sales_email} about={`We'd like a bigger plan for ${brand.name}.`} />
            </div>
          </div>
        )}
      {p && <LimitsDialog open={editing} onClose={() => setEditing(false)} brand={brand} limits={p.limits} />}
    </Card>
  );
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const full = used >= limit;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{label}</span>
        <span className={cn("tabular-nums", full ? "font-semibold text-warning" : "text-muted-foreground")}>{used} of {limit}{full && " (full)"}</span>
      </div>
      <div className="mt-1.5 h-2 rounded-full bg-ground" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used}>
        <div className={cn("h-2 rounded-full", full ? "bg-amber" : "bg-brand")} style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
      </div>
    </div>
  );
}

const FIELDS: [keyof PlanLimits, string][] = [["sub_brands", "Sub-brands"], ["stores", "Store locations"], ["people_per_store", "Managers per store"]];

function LimitsDialog({ open, onClose, brand, limits }: { open: boolean; onClose(): void; brand: Brand; limits: PlanLimits }) {
  return (
    <Dialog open={open} onClose={onClose} title={`Plan limits for ${brand.name}`} description="Lowering a number never removes anything. It only stops new additions.">
      <LimitsForm brand={brand} limits={limits} onClose={onClose} />
    </Dialog>
  );
}

// Mounted only while the dialog is open, so it always starts from the saved numbers.
function LimitsForm({ brand, limits, onClose }: { brand: Brand; limits: PlanLimits; onClose(): void }) {
  const qc = useQueryClient(); const toast = useToast();
  const [values, setValues] = useState(limits);
  const save = useMutation({
    mutationFn: () => api.patch(`/brands/${brand.id}/limits`, values),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["brands", brand.id, "plan"] }); toast.success("Limits updated"); onClose(); },
    onError: (e: ApiError) => toast.error(Object.values(e.fields)[0] ?? e.message),
  });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      {FIELDS.map(([key, label]) => (
        <Input key={key} label={label} type="number" inputMode="numeric" min={1} max={1000} required value={values[key] || ""}
          onChange={(e) => setValues((v) => ({ ...v, [key]: Number(e.target.value) }))} />
      ))}
      <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" loading={save.isPending}>Save</Button></div>
    </form>
  );
}
