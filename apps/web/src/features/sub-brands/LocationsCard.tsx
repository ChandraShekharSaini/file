import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Alert, Button, Card, CardHeader, Dialog, Input, Switch, useToast } from "../../components/ui";
import { api, ApiError, get, showPlanLimit } from "../../lib/api";
import type { AdminSubBrand, BrandPlan, StoreLocation } from "../../types/api";

const KEYS = [["sub-brands"], ["public-sub-brands"], ["users"], ["leads"], ["brands"]];

/** The showrooms one sub-brand trades from. Its owner (and admins) add, edit and switch them off here. */
export function LocationsCard({ sb, title = "Store locations" }: { sb: AdminSubBrand; title?: string }) {
  const qc = useQueryClient(); const toast = useToast();
  const [dlg, setDlg] = useState<StoreLocation | "new" | null>(null);
  const refresh = () => KEYS.forEach((queryKey) => qc.invalidateQueries({ queryKey }));
  // Loaded with the page, so a full plan is reported on the click and not after the form is filled in.
  const plan = useQuery({ queryKey: ["brands", sb.brand.id, "plan"], queryFn: () => get<BrandPlan>(`/brands/${sb.brand.id}/plan`), refetchOnMount: "always" }).data;
  const full = !!plan && sb.is_active && plan.stores.length >= plan.limits.stores;
  // A full brand may still list one of its existing stores under another of its sub-brands.
  const listed = new Set(sb.locations.map((l) => l.name.toLowerCase()));
  const reusable = full ? plan.stores.map((s) => s.name).filter((n) => !listed.has(n.toLowerCase())) : [];
  const add = () => {
    if (!full || reusable.length) return setDlg("new");
    showPlanLimit({ salesEmail: plan.sales_email,
      message: `${sb.brand.name}'s plan allows ${plan.limits.stores} store locations (now: ${plan.stores.map((s) => s.name).join(", ")}). Contact our sales team to add more.` });
  };
  const toggle = useMutation({
    mutationFn: (l: StoreLocation) => api.patch(`/sub-brands/${sb.id}/locations/${l.id}`, { is_active: !l.is_active }),
    onSuccess: () => { refresh(); toast.success("Location updated"); },
    onError: (e: ApiError) => toast.error(e.message),
  });
  return (
    <Card>
      <CardHeader title={title} description="Visitors choose one of these at check-in. Give each one a manager, or its check-ins go to the owner."
        action={<Button variant="outline" size="sm" onClick={add}><Plus className="size-4" aria-hidden />Add location</Button>} />
      <ul className="divide-y divide-line">
        {sb.locations.map((l) => (
          <li key={l.id} className="flex items-center gap-3 px-4 py-3 sm:px-6">
            <MapPin className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{l.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{l.address ?? (l.is_active ? "No address" : "Switched off")}</span></span>
            <Switch checked={l.is_active} label={`${l.is_active ? "Switch off" : "Switch on"} ${l.name}`} onChange={() => toggle.mutate(l)} disabled={toggle.isPending} loading={toggle.isPending && toggle.variables?.id === l.id} />
            <Button variant="ghost" size="sm" aria-label={`Edit ${l.name}`} onClick={() => setDlg(l)}><Pencil className="size-4" aria-hidden /></Button>
          </li>
        ))}
      </ul>
      {dlg && <LocationDialog sb={sb} location={dlg === "new" ? null : dlg} reusable={dlg === "new" ? reusable : []} onSaved={refresh} onClose={() => setDlg(null)} />}
    </Card>
  );
}

function LocationDialog({ sb, location, reusable, onSaved, onClose }: { sb: AdminSubBrand; location: StoreLocation | null; reusable: string[]; onSaved(): void; onClose(): void }) {
  const toast = useToast();
  const [name, setName] = useState(location?.name ?? ""); const [address, setAddress] = useState(location?.address ?? "");
  const [err, setErr] = useState("");
  const save = useMutation({
    mutationFn: () => {
      const body = { name, address: address.trim() || null };
      return location ? api.patch(`/sub-brands/${sb.id}/locations/${location.id}`, body) : api.post(`/sub-brands/${sb.id}/locations`, body);
    },
    onSuccess: () => { onSaved(); toast.success(location ? "Location updated" : "Location added"); onClose(); },
    onError: (e: ApiError) => setErr(e.fields.name ?? e.fields.address ?? e.message),
  });
  return (
    <Dialog open onClose={onClose} title={location ? "Edit location" : "Add location"} description={sb.name}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setErr(""); save.mutate(); }}>
        <Input label="Location name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. Jubilee Hills" required autoFocus
          hint={reusable.length ? `Your plan's stores are all used. You can add: ${reusable.join(", ")}.` : undefined} />
        <Input label="Address" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} hint="Optional." />
        {err && <Alert tone="error">{err}</Alert>}
        <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>Cancel</Button><Button type="submit" loading={save.isPending} disabled={!name.trim()}>Save</Button></div>
      </form>
    </Dialog>
  );
}
