import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, CheckCircle2, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, Card, useToast } from "../../components/ui";
import { api, get } from "../../lib/api";
import { initials } from "../../lib/utils";
import type { CreatedLead, SubBrand } from "../../types/api";
import { AUTO, toBody, type Form } from "./checkin-schema";

export type Created = { lead: CreatedLead; values: Form; failed: string[] };

const RESET_SECONDS = 30;

/** Confirmation. On the public page it resets itself after a countdown so the next visitor never sees the previous one's details. */
export function Done({ lead, values, failed, staff, onNext }: Created & { staff: boolean; onNext(): void }) {
  const toast = useToast();
  const [left, setLeft] = useState(RESET_SECONDS);
  const [paused, setPaused] = useState(staff);
  useEffect(() => {
    if (paused) return;
    if (left <= 0) { onNext(); return; }
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left, paused, onNext]);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Card>
        <div className="bg-hero px-6 py-10 text-center text-white sm:px-8">
          <span className="mx-auto grid size-16 place-items-center rounded-full bg-white/15 ring-1 ring-white/30 ring-inset"><CheckCircle2 className="size-9" aria-hidden /></span>
          <h1 className="mt-4 text-balance text-white">
            {lead.already_checked_in ? `You're already checked in, ${lead.full_name.split(" ")[0]}` : lead.repeat_count ? `Welcome back, ${lead.full_name.split(" ")[0]}` : `You're checked in, ${lead.full_name.split(" ")[0]}`}</h1>
          <p className="mt-2 text-hero-soft">
            {lead.already_checked_in ? `We found your check-in from a moment ago, so we haven't made a second one. ${lead.assigned_manager.full_name} already knows you're here.`
              : values.channel === "phone" ? `The enquiry is saved with ${lead.assigned_manager.full_name}.`
              : `${lead.assigned_manager.full_name} has been notified and will meet you shortly.`}</p>
        </div>
        <div className="space-y-6 p-6 sm:p-8">
          <div className="flex items-center gap-4 rounded-2xl border border-blush bg-tint p-4">
            <Avatar name={lead.assigned_manager.full_name} large />
            <div className="leading-snug"><p className="text-xs text-muted-foreground">{staff ? "Assigned to" : "You'll be met by"}</p><p className="font-display text-base font-bold">{lead.assigned_manager.full_name}</p>
              <p className="text-sm text-muted-foreground">{lead.sub_brand.name} · {lead.brand.name}</p></div>
          </div>
          <dl className="divide-y divide-line text-sm">
            <Row k="Visiting" v={lead.store ? `${lead.sub_brand.name}, ${lead.store}` : lead.sub_brand.name} />
            <Row k="Reason for visit" v={lead.reason} />
            <Row k="Reference" v={
              <button onClick={() => { navigator.clipboard?.writeText(lead.id); toast.success("Reference copied"); }} className="btn btn-ghost btn-sm tabular-nums" title="Copy full reference">
                {lead.id.slice(0, 8).toUpperCase()}<Copy className="size-4" aria-hidden />
              </button>} />
          </dl>
          {failed.length > 0 && <Alert tone="error">Saved, but these files could not be attached: {failed.join(", ")}. Add them from the check-in details or ask its manager.</Alert>}
          {staff && !lead.can_open && <p className="text-sm text-muted-foreground">This check-in belongs to someone else's list, so it won't appear in yours.</p>}
          <AlsoRegister values={values} primary={lead} staff={staff} onAsk={() => setPaused(true)} />

          <div className="space-y-3">
            <Button autoFocus onClick={onNext} size="lg" className="w-full">Check in another visitor</Button>
            {staff && lead.can_open && <Link to={`/check-ins?q=${encodeURIComponent(lead.full_name)}`} className="btn btn-secondary w-full">View in check-ins</Link>}
            {!staff && <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground" aria-live="off">
              <span>{paused ? "Paused" : `This screen clears in ${left}s to protect your details`}</span>
              <button type="button" onClick={() => { setPaused((p) => !p); if (paused) setLeft(RESET_SECONDS); }} className="font-medium text-brand hover:underline">{paused ? "Resume" : "Keep open"}</button>
            </div>}
            {!staff && <div className="h-1 overflow-hidden rounded-full bg-ground" aria-hidden><div className="h-full rounded-full bg-brand transition-[width] duration-1000 ease-linear" style={{ width: paused ? "100%" : `${(left / RESET_SECONDS) * 100}%` }} /></div>}
          </div>
        </div>
      </Card>
    </div>
  );
}

/**
 * Customers interested in both sub-brands of a brand get a separate check-in under each, only after they say yes.
 * Each keeps its own record, manager and values.
 */
function AlsoRegister({ values, primary, staff, onAsk }: { values: Form; primary: CreatedLead; staff: boolean; onAsk(): void }) {
  const others = useQuery({ queryKey: ["public-sub-brands"], queryFn: () => get<SubBrand[]>("/public/sub-brands") });
  const [done, setDone] = useState<Record<string, CreatedLead>>({});
  const keys = useRef<Record<string, string>>({});
  const add = useMutation({
    mutationFn: async (subBrandId: string) => {
      const key = (keys.current[subBrandId] ??= crypto.randomUUID());
      const body = toBody({ ...values, sub_brand_id: subBrandId, assigned_user_id: AUTO }, staff);
      return (await api.post<{ data: CreatedLead }>(staff ? "/leads/staff" : "/leads", body, { headers: { "Idempotency-Key": key } })).data.data;
    },
    onSuccess: (lead) => setDone((d) => ({ ...d, [lead.sub_brand.id]: lead })),
  });
  const siblings = (others.data ?? []).filter((s) => s.brand.id === primary.brand.id && s.id !== primary.sub_brand.id);
  if (!siblings.length) return null;
  return (
    <div className="space-y-3 rounded-2xl border border-line p-4">
      {siblings.map((s) => done[s.id]
        ? <p key={s.id} role="status" className="text-sm"><Check className="mr-1.5 inline size-4 align-text-bottom text-success" aria-hidden />Also registered with {s.name}: {done[s.id].assigned_manager.full_name}.</p>
        : (
          <div key={s.id} className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">Interested in {s.name} too? It gets its own check-in.</p>
            <Button variant="secondary" size="sm" loading={add.isPending && add.variables === s.id} onClick={() => { onAsk(); add.mutate(s.id); }}>Yes, register with {s.name}</Button>
          </div>
        ))}
      {add.isError && <Alert tone="error">{(add.error as Error).message}</Alert>}
    </div>
  );
}

const Avatar = ({ name, large }: { name: string; large?: boolean }) =>
  <span className={`grid shrink-0 place-items-center rounded-full bg-white font-display font-bold text-deep ring-1 ring-blush ring-inset ${large ? "size-12 text-base" : "size-6 text-xs"}`}>{initials(name)}</span>;

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-4 py-4"><dt className="text-muted-foreground">{k}</dt><dd className="max-w-[60%] text-right font-medium">{v}</dd></div>
);
