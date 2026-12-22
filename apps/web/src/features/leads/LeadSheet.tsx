import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CalendarClock, CalendarDays, Check, ChevronDown, ChevronUp, ClipboardList, Copy, Hammer, IndianRupee, Layers, Link2, Mail, MapPin, Megaphone, NotebookPen, Package, Pencil, Phone, Repeat, Store, UserCheck, UserRound, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Controller, FormProvider, useForm } from "react-hook-form";
import { z } from "zod";
import { Alert, Badge, Button, Combobox, Input, Segmented, Sheet, Textarea, useToast } from "../../components/ui";
import { api, ApiError, apiUrl, get } from "../../lib/api";
import { CUSTOMER_TYPE_LABEL, STATUS_LABEL, storeNames, labelOptions, managerOptions, toOptions } from "../../lib/lead-options";
import { cn, fmtDateTime, initials } from "../../lib/utils";
import type { AdminSubBrand, EventSummary, Lead, LeadFile, ManagerOption, Page } from "../../types/api";
import { useAuth } from "../auth/AuthContext";
import { EnquiryFields, enquiryShape } from "./EnquiryFields";
import { ExtraPhones, extraPhonesShape } from "./ExtraPhones";
import { LeadVisits } from "./LeadVisits";
import { FileDrop, FileRow, MAX_FILES, uploadDrawing } from "./FileDrop";

/** Check-in details in a right-hand side panel, with previous/next to step through the current page. */
export function LeadSheet({ lead, items, onSelect, onClose }:
  { lead: Lead | null; items: Lead[]; onSelect(l: Lead): void; onClose(): void }) {
  // Keep the last lead mounted while the panel slides out, so the content doesn't vanish mid-animation.
  const [last, setLast] = useState<Lead | null>(null);
  if (lead && lead !== last) setLast(lead);
  const l = lead ?? last;
  const i = l ? items.findIndex((x) => x.id === l.id) : -1;
  const ref = l?.id.slice(0, 8).toUpperCase() ?? "";
  const [copied, setCopied] = useState(false);
  const copy = () => { void navigator.clipboard?.writeText(l!.id); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  const step = (n: number) => { const t = items[i + n]; if (t) onSelect(t); };
  const [editing, setEditing] = useState(false);
  useEffect(() => setEditing(false), [lead?.id]);

  useEffect(() => {
    if (!lead || editing) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea,select,[role=combobox]")) return;
      if (e.key === "ArrowDown" || e.key === "j") step(1);
      if (e.key === "ArrowUp" || e.key === "k") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <Sheet open={!!lead} onClose={onClose} title="Check-in details" description={l ? `Reference ${ref}` : undefined}
      header={l && (
        <div className="flex items-center gap-1">
          <span className="text-sm font-semibold text-muted-foreground">Check-in details</span>
          {i >= 0 && <span className="ml-2 text-xs text-muted-foreground tabular-nums">{i + 1} of {items.length}</span>}
        </div>
      )}
      footer={l && (
        <div className="flex flex-wrap items-center gap-2">
          <a href={`tel:${l.phone}`} className="btn btn-primary flex-1"><Phone className="size-4" />Call</a>
          {l.email && <a href={`mailto:${l.email}`} className="btn btn-secondary flex-1"><Mail className="size-4" />Email</a>}
          <button type="button" disabled={i <= 0} onClick={() => step(-1)} aria-label="Previous check-in" className="btn btn-secondary size-11 min-h-0 p-0"><ChevronUp className="size-4" /></button>
          <button type="button" disabled={i < 0 || i >= items.length - 1} onClick={() => step(1)} aria-label="Next check-in" className="btn btn-secondary size-11 min-h-0 p-0"><ChevronDown className="size-4" /></button>
        </div>
      )}>
      {l && (editing ? <EditLead key={l.id} lead={l} onSaved={(x) => { onSelect(x); setEditing(false); }} onCancel={() => setEditing(false)} /> : (
        <div className="space-y-6">
          <div className="flex items-center gap-4">
            {l.has_photo
              ? <img src={apiUrl(`/leads/${l.id}/photo`)} alt={`Photo of ${l.full_name}`} className="size-20 shrink-0 rounded-2xl object-cover ring-1 ring-line" />
              : <span className="grid size-20 shrink-0 place-items-center rounded-2xl bg-tint font-display text-2xl font-extrabold text-deep">{initials(l.full_name)}</span>}
            <div className="min-w-0">
              <h2 className="break-words text-xl">{l.full_name}</h2>
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground"><CalendarClock className="size-4 shrink-0" aria-hidden />{fmtDateTime(l.created_at)}</p>
              <button type="button" onClick={copy} title="Copy full reference"
                className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-ctl bg-ground px-2 py-1 text-xs font-semibold tracking-wide text-muted-foreground tabular-nums ring-1 ring-line transition-colors ring-inset hover:text-ink">
                {ref}{copied ? <Check className="size-3.5 text-success" aria-label="Copied" /> : <Copy className="size-3.5" aria-hidden />}
              </button>
            </div>
          </div>

          {!!l.repeat_count && <RepeatNotice lead={l} />}

          <Manage key={`manage-${l.id}`} lead={l} onChanged={onSelect} onGone={onClose} onEdit={() => setEditing(true)} />

          <Section title="Contact">
            <D k="Email" icon={Mail}>{l.email ? <a className="link break-all" href={`mailto:${l.email}`}>{l.email}</a> : NONE}</D>
            <D k="Phone" icon={Phone}><a className="link tabular-nums" href={`tel:${l.phone}`}>{l.phone}</a></D>
            {l.extra_phones.map((p, i) => <D key={p} k={`Phone ${i + 2}`} icon={Phone}><a className="link tabular-nums" href={`tel:${p}`}>{p}</a></D>)}
          </Section>

          <Section title={l.channel === "phone" ? "Phone enquiry" : "Visit"}>
            <div className="px-4 py-3"><p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{l.channel === "phone" ? "Enquiry notes" : "Reason for visit"}</p>
              <p className={cn("mt-1 text-sm", !l.reason && "text-muted-foreground")}>{l.reason || "No reason given."}</p></div>
          </Section>

          <Section title="Notes">
            <div className="flex gap-3 px-4 py-3"><NotebookPen className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <p className={cn("min-w-0 text-sm break-words whitespace-pre-wrap", !l.notes && "text-muted-foreground")}>{l.notes || "No notes. Add requirements, a preferred site visit date or special instructions with Edit details."}</p></div>
          </Section>

          <Section title="Enquiry">
            <D k="Location" icon={MapPin}>{l.location ?? NONE}</D>
            <D k="Lead source" icon={Megaphone}>{l.lead_source ?? NONE}</D>
            <D k="Customer type" icon={UserRound}>{l.customer_type ? CUSTOMER_TYPE_LABEL[l.customer_type] : NONE}</D>
            <D k="Project stage" icon={Hammer}>{l.project_stage ?? NONE}</D>
            <D k="Product" icon={Package}>{l.product_category ?? NONE}</D>
            <D k="Drawing link" icon={Link2}>{l.drawing_link ? <a className="link break-all" href={l.drawing_link} target="_blank" rel="noreferrer noopener">Open</a> : NONE}</D>
          </Section>

          <Section title={`Value (${l.sub_brand.name})`}>
            <D k="Quotation" icon={IndianRupee}>{money(l.quotation_value)}</D>
            <D k="Order" icon={IndianRupee}>{money(l.order_value)}</D>
          </Section>

          <Drawings key={`files-${l.id}`} leadId={l.id} />

          <LeadVisits key={`visits-${l.id}`} lead={l} onChanged={onSelect} />

          <Section title="Routing">
            <D k="Brand" icon={Building2}>{l.brand.name}</D>
            <D k="Sub-brand" icon={Layers}>{l.sub_brand.name}</D>
            <D k="Store" icon={Store}>{l.store ?? NONE}</D>
            <D k="Event" icon={CalendarDays}>{l.event?.name ?? NONE}</D>
            <D k="Assigned to" icon={UserCheck}>{l.assigned_manager.full_name}</D>
            <D k="Attended by" icon={UserCheck}>{l.attended_by?.full_name ?? NONE}</D>
            <D k="Registered by" icon={ClipboardList}>{l.registered_by?.full_name ?? <Badge>Public form</Badge>}</D>
          </Section>
        </div>
      ))}
    </Sheet>
  );
}

/** Amber "visited before" tag shown wherever a check-in appears. */
export const RepeatBadge = ({ n }: { n: number }) => (
  <span title={`${n} earlier ${n === 1 ? "visit" : "visits"} by the same person (same phone or email) at this sub-brand`}
    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber/25 px-2 py-0.5 text-xs font-semibold text-warning ring-1 ring-amber/50 ring-inset">
    <Repeat className="size-3.5" aria-hidden />Repeat {n > 1 ? `×${n + 1}` : "visit"}
  </span>
);

/** Banner + earlier visits for a returning visitor. Matches on phone, then filters out this check-in. */
function RepeatNotice({ lead }: { lead: Lead }) {
  const earlier = useQuery({
    queryKey: ["leads", "earlier", lead.id],
    queryFn: () => get<Page<Lead>>("/leads", { q: lead.phone, sub_brand_id: lead.sub_brand.id, page_size: 8 }),
  });
  const rows = earlier.data?.items.filter((x) => x.id !== lead.id && x.channel === "walk_in" && x.created_at < lead.created_at) ?? [];
  const n = lead.repeat_count ?? 0;
  return (
    <section aria-label="Repeat visitor" className="rounded-xl border border-amber/60 bg-amber/15 p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold text-warning"><Repeat className="size-4" aria-hidden />Repeat visitor: visit {n + 1}</p>
      <p className="mt-1 text-muted-foreground">
        {lead.full_name} has checked in to {lead.sub_brand.name} {n} earlier {n === 1 ? "time" : "times"}{lead.last_visit_at ? `, most recently ${fmtDateTime(lead.last_visit_at)}` : ""}.
        Matched by phone or email.
      </p>
      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-amber/40 rounded-lg bg-card/70 ring-1 ring-amber/40 ring-inset">
          {rows.map((x) => (
            <li key={x.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0 truncate">{x.reason || "No reason given"}</span>
              <time className="shrink-0 text-xs text-muted-foreground tabular-nums" dateTime={x.created_at}>{fmtDateTime(x.created_at)}</time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section aria-label={title}>
    <h3 className="mb-2 text-xs font-semibold tracking-[0.08em] text-field uppercase">{title}</h3>
    <dl className="divide-y divide-line rounded-xl border border-line bg-card text-sm">{children}</dl>
  </section>
);

const D = ({ k, icon: Icon, children }: { k: string; icon: LucideIcon; children: React.ReactNode }) =>
  <div className="flex items-center justify-between gap-4 px-4 py-3">
    <dt className="flex items-center gap-2 text-muted-foreground"><Icon className="size-4 shrink-0" aria-hidden />{k}</dt>
    <dd className="min-w-0 text-right font-medium">{children}</dd>
  </div>;

const NONE = <span className="font-normal text-muted-foreground">Not given</span>;
const money = (v: string | null) => (v === null ? NONE : <span className="tabular-nums">{Number(v).toLocaleString("en-IN", { style: "currency", currency: "INR" })}</span>);

/** Saves a change and puts the returned lead back on screen and in every list. */
function useLeadChange(onDone: (lead: Lead) => void) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async ({ url, body }: { url: string; body: object }) => (await api.patch<{ data: Lead }>(url, body)).data.data,
    onSuccess: (lead) => {
      void qc.invalidateQueries({ queryKey: ["leads"] });
      void qc.invalidateQueries({ queryKey: ["managers"] });
      toast.success("Saved");
      onDone(lead);
    },
    onError: (e: ApiError) => toast.error(Object.values(e.fields ?? {})[0] ?? e.message),
  });
}

/** The two things changed most often: where the lead stands and who has it. */
function Manage({ lead, onChanged, onGone, onEdit }: { lead: Lead; onChanged(l: Lead): void; onGone(): void; onEdit(): void }) {
  const { user } = useAuth();
  const managers = useQuery({ queryKey: ["managers", lead.sub_brand.id], queryFn: () => get<ManagerOption[]>(`/sub-brands/${lead.sub_brand.id}/managers`) });
  const status = useLeadChange(onChanged);
  // A manager who hands a lead to a colleague can't see it any more.
  const assign = useLeadChange((l) => (user?.role === "manager" && l.assigned_manager.id !== user.id ? onGone() : onChanged(l)));
  const needsManager = lead.assignment_method === "previous_unavailable";
  const options = managerOptions(managers.data ?? [], lead.store);
  const current = options.some((o) => o.value === lead.assigned_manager.id);
  return (
    <div className="space-y-4">
      {needsManager && <Alert tone="error">This returning customer's earlier manager is unavailable. Confirm or change who handles it.</Alert>}
      <Combobox label="Status" value={lead.status ?? ""} placeholder="Not tracked" disabled={status.isPending}
        onChange={(v) => status.mutate({ url: `/leads/${lead.id}`, body: { status: v } })} options={labelOptions(STATUS_LABEL)} />
      <Combobox label="Assigned manager" value={lead.assigned_manager.id} loading={managers.isLoading} disabled={assign.isPending}
        onChange={(v) => assign.mutate({ url: `/leads/${lead.id}/assignee`, body: { assigned_user_id: v } })}
        options={current ? options : [{ value: lead.assigned_manager.id, label: lead.assigned_manager.full_name }, ...options]} />
      {needsManager && current && <Button variant="outline" size="sm" loading={assign.isPending} onClick={() => assign.mutate({ url: `/leads/${lead.id}/assignee`, body: { assigned_user_id: lead.assigned_manager.id } })}>Keep {lead.assigned_manager.full_name}</Button>}
      <Button variant="secondary" size="sm" onClick={onEdit}><Pencil className="size-4" aria-hidden />Edit details</Button>
    </div>
  );
}

const amount = z.string().trim().regex(/^(\d{1,10}(\.\d{1,2})?)?$/, "Enter an amount, like 125000 or 125000.50");
const editSchema = z.object({
  full_name: z.string().trim().min(2, "Enter the customer's full name").max(200),
  email: z.string().trim().refine((v) => !v || z.email().safeParse(v).success, "Enter a valid email address"),
  phone: z.string().trim().min(7, "Enter a valid phone number").max(32),
  extra_phones: extraPhonesShape,
  notes: z.string().trim().max(2000, "Keep it under 2000 characters"),
  event_id: z.string(),
  // Very old check-ins have no reason; that must not block editing the rest.
  reason: z.string().trim().max(500).refine((v) => !v || v.length >= 3, "Add a little more detail"),
  quotation_value: amount, order_value: amount,
  store: z.string(),
  ...enquiryShape,
});
type Edit = z.infer<typeof editSchema>;

function EditLead({ lead, onSaved, onCancel }: { lead: Lead; onSaved(l: Lead): void; onCancel(): void }) {
  const initial = { ...Object.fromEntries(Object.keys(editSchema.shape).map((k) => [k, (lead as unknown as Record<string, unknown>)[k] ?? ""])), event_id: lead.event?.id ?? "" } as Edit;
  const form = useForm<Edit>({ resolver: zodResolver(editSchema), defaultValues: initial });
  const { register, handleSubmit, formState: { errors, dirtyFields } } = form;
  const save = useLeadChange(onSaved);
  const subBrands = useQuery({ queryKey: ["sub-brands", "filter"], queryFn: () => get<AdminSubBrand[]>("/sub-brands") });
  const events = useQuery({ queryKey: ["events", "open", lead.sub_brand.id], queryFn: () => get<EventSummary[]>("/events", { sub_brand_id: lead.sub_brand.id, is_active: true }) });
  // The lead's own event stays selectable after it closes.
  const eventOptions = [...(lead.event && !events.data?.some((e) => e.id === lead.event?.id) ? [{ value: lead.event.id, label: lead.event.name }] : []),
    ...(events.data ?? []).map((e) => ({ value: e.id, label: e.name }))];
  const open = storeNames(subBrands.data?.filter((s) => s.id === lead.sub_brand.id) ?? []);
  // A store switched off since the visit stays listed on its own check-ins.
  const stores = lead.store && !open.includes(lead.store) ? [lead.store, ...open] : open;
  // Only what changed is sent; clearing an optional field sends null (the list of numbers is sent whole, without blanks).
  const submit = (v: Edit) => {
    const value = (k: keyof Edit) => (k === "extra_phones" ? v.extra_phones.map((p) => p.trim()).filter(Boolean) : v[k] === "" ? null : v[k]);
    const body = Object.fromEntries(Object.keys(dirtyFields).map((k) => [k, value(k as keyof Edit)]));
    if (Object.keys(body).length) save.mutate({ url: `/leads/${lead.id}`, body });
    else onCancel();
  };
  return (
    <FormProvider {...form}>
      <form onSubmit={handleSubmit(submit)} noValidate className="flex flex-col gap-4">
        <Input label="Full name" error={errors.full_name?.message} {...register("full_name")} />
        <Input label="Phone number" type="tel" error={errors.phone?.message} {...register("phone")} />
        <ExtraPhones />
        <Input label="Email address (optional)" type="email" error={errors.email?.message} {...register("email")} />
        <Textarea label="Requirements and notes" maxLength={2000} rows={4} hint="Customer requirements, preferred site visit date, special instructions."
          error={errors.notes?.message} {...register("notes")} />
        <Textarea label={lead.channel === "phone" ? "Enquiry notes" : "Reason for visit"} maxLength={500} error={errors.reason?.message} {...register("reason")} />
        <Controller control={form.control} name="store" render={({ field }) => (
          <Segmented label="Store" value={field.value} onChange={field.onChange} options={toOptions(stores)} />
        )} />
        <Controller control={form.control} name="event_id" render={({ field }) => (
          <Combobox label="Event" value={field.value} onChange={field.onChange} allLabel="Not from an event" options={eventOptions} />
        )} />
        <EnquiryFields optional />
        <Input label="Quotation value (₹)" inputMode="decimal" error={errors.quotation_value?.message} {...register("quotation_value")} />
        <Input label="Order value (₹)" inputMode="decimal" error={errors.order_value?.message} {...register("order_value")} />
        <div className="flex gap-2">
          <Button type="submit" loading={save.isPending} className="flex-1">Save changes</Button>
          <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </FormProvider>
  );
}

function Drawings({ leadId }: { leadId: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const key = ["leads", "files", leadId];
  const files = useQuery({ queryKey: key, queryFn: () => get<LeadFile[]>(`/leads/${leadId}/files`) });
  const done = () => void qc.invalidateQueries({ queryKey: key });
  const add = useMutation({
    mutationFn: async (list: File[]) => { for (const f of list) await uploadDrawing(leadId, f); },
    onSettled: done, onError: (e: ApiError) => toast.error(e.message),
  });
  const remove = useMutation({ mutationFn: (id: string) => api.delete(`/leads/${leadId}/files/${id}`), onSettled: done, onError: (e: ApiError) => toast.error(e.message) });
  return (
    <section aria-label="Drawings" className="space-y-2">
      <h3 className="text-xs font-semibold tracking-[0.08em] text-field uppercase">Drawings</h3>
      {!!files.data?.length && (
        <ul className="space-y-2">{files.data.map((f) => (
          <FileRow key={f.id} name={f.filename} size={f.size} href={apiUrl(`/leads/${leadId}/files/${f.id}`)} onRemove={() => remove.mutate(f.id)} />
        ))}</ul>
      )}
      <FileDrop room={MAX_FILES - (files.data?.length ?? 0)} busy={add.isPending} onFiles={(f) => add.mutate(f)} />
    </section>
  );
}
