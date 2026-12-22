import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Eye, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Badge, Button, Card, Combobox, Dialog, EmptyState, Input, PageHeader, RowActions, Segmented, Sheet, Switch, Table, TableSkeleton, Td, Th, useToast } from "../../components/ui";
import { api, ApiError, get } from "../../lib/api";
import { atLeast } from "../../lib/roles";
import { fmtDate } from "../../lib/utils";
import type { AdminSubBrand, Bucket, EventDetail, EventSummary } from "../../types/api";
import { useAuth } from "../auth/AuthContext";

const STATE = [{ value: "open", label: "Open" }, { value: "closed", label: "Closed" }, { value: "all", label: "All" }];
const inr = (v: string) => Number(v).toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const dates = (e: Pick<EventSummary, "starts_on" | "ends_on">) =>
  e.starts_on ? (e.ends_on && e.ends_on !== e.starts_on ? `${fmtDate(e.starts_on)} to ${fmtDate(e.ends_on)}` : fmtDate(e.starts_on)) : e.ends_on ? `Until ${fmtDate(e.ends_on)}` : "No dates";

export default function Events() {
  const { user } = useAuth();
  const canManage = atLeast(user, "sub_brand_admin");
  const [state, setState] = useState("open");
  const [selected, setSelected] = useState<string | null>(null);
  const [dialog, setDialog] = useState<EventSummary | "new" | null>(null);
  const events = useQuery({
    queryKey: ["events", "list", state],
    queryFn: () => get<EventSummary[]>("/events", state === "all" ? {} : { is_active: state === "open" }),
  });
  const rows = events.data ?? [];

  return (
    <>
      <PageHeader title="Events" description="Exhibitions, campaigns and other occasions. See how many leads each one brought in."
        action={canManage ? <Button onClick={() => setDialog("new")}><Plus className="size-4" aria-hidden />New event</Button> : undefined} />
      <Card className="overflow-hidden">
        <div className="border-b border-line p-4 sm:max-w-sm"><Segmented label="Show" value={state} onChange={setState} options={STATE} /></div>
        <Table label="Events" min="48rem" busy={events.isFetching && !events.isLoading}>
          <thead><tr><Th>Event</Th><Th>Sub-brand</Th><Th>Dates</Th><Th>Leads</Th><Th>Won</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
          {events.isLoading ? <TableSkeleton cols={7} /> : (
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} tabIndex={0} aria-label={`View ${e.name}`} className="cursor-pointer" onClick={() => setSelected(e.id)}
                  onKeyDown={(k) => { if (k.key === "Enter") setSelected(e.id); }}>
                  <Td><p className="font-semibold text-ink">{e.name}</p>{e.venue && <p className="text-xs text-muted-foreground">{e.venue}</p>}</Td>
                  <Td><p className="font-medium">{e.sub_brand.name}</p><p className="text-xs text-muted-foreground">{e.brand.name}</p></Td>
                  <Td className="tabular-nums">{dates(e)}</Td>
                  <Td className="font-semibold tabular-nums">{e.lead_count}</Td>
                  <Td className="tabular-nums">{e.won_count}</Td>
                  <Td><Badge tone={e.is_active ? "success" : "neutral"}>{e.is_active ? "Open" : "Closed"}</Badge></Td>
                  <Td className="w-16 text-right"><RowActions label={`Actions for ${e.name}`} items={[
                    { label: "View details", icon: Eye, onSelect: () => setSelected(e.id) },
                    ...(canManage ? [{ label: "Edit", icon: Pencil, onSelect: () => setDialog(e) }] : []),
                  ]} /></Td>
                </tr>
              ))}
            </tbody>
          )}
        </Table>
        {events.isError && <EmptyState title="Couldn't load events" text={(events.error as Error).message} action={<Button onClick={() => events.refetch()}>Retry</Button>} />}
        {events.data && !rows.length && (
          <EmptyState title={state === "closed" ? "No closed events" : "No events yet"}
            text={canManage ? "Create an event, then tag check-ins to it or import a list of leads into it." : "Events your team sets up will appear here."}
            action={canManage ? <Button onClick={() => setDialog("new")}>New event</Button> : undefined} />
        )}
      </Card>

      <EventSheet id={selected} canManage={canManage} onClose={() => setSelected(null)} onEdit={(e) => setDialog(e)} />
      {dialog && <EventDialog event={dialog === "new" ? null : dialog} onClose={() => setDialog(null)} />}
    </>
  );
}

function Bars({ title, items, total }: { title: string; items: Bucket[]; total: number }) {
  return (
    <section aria-label={title}>
      <h3 className="mb-2 text-xs font-semibold tracking-[0.08em] text-field uppercase">{title}</h3>
      {items.length === 0 ? <p className="text-sm text-muted-foreground">No leads yet.</p> : (
        <ul className="space-y-2 rounded-xl border border-line bg-card p-4 text-sm">
          {items.map((b) => (
            <li key={b.key}>
              <div className="flex justify-between gap-3"><span className="min-w-0 truncate">{b.name}</span><span className="font-semibold tabular-nums">{b.count}</span></div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ground" role="presentation">
                <div className="h-full rounded-full bg-brand" style={{ width: `${total ? Math.round((b.count / total) * 100) : 0}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** One event's numbers. Counts follow the viewer's access, so a manager sees their own leads only. */
function EventSheet({ id, canManage, onClose, onEdit }: { id: string | null; canManage: boolean; onClose(): void; onEdit(e: EventSummary): void }) {
  const detail = useQuery({ queryKey: ["events", "detail", id], enabled: !!id, queryFn: () => get<EventDetail>(`/events/${id}`) });
  const d = detail.data;
  return (
    <Sheet open={!!id} onClose={onClose} title={d?.name ?? "Event"} description={d ? `${d.sub_brand.name} · ${dates(d)}` : undefined}
      footer={d && (
        <div className="flex gap-2">
          <Link to={`/check-ins?event=${d.id}`} className="btn btn-primary flex-1">View the {d.lead_count} {d.lead_count === 1 ? "lead" : "leads"}</Link>
          {canManage && <Button variant="secondary" onClick={() => { onEdit(d); onClose(); }}><Pencil className="size-4" aria-hidden />Edit</Button>}
        </div>
      )}>
      {detail.isError && <Alert tone="error">{(detail.error as Error).message}</Alert>}
      {d && (
        <div className="space-y-6">
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><CalendarDays className="size-4" aria-hidden />{d.venue ? `${d.venue}, ` : ""}{dates(d)}
            <Badge tone={d.is_active ? "success" : "neutral"}>{d.is_active ? "Open" : "Closed"}</Badge></div>
          <dl className="grid grid-cols-3 gap-3 text-center">
            {[["Leads", d.lead_count], ["Won", d.won_count], ["Win rate", d.lead_count ? `${Math.round((d.won_count / d.lead_count) * 100)}%` : "-"]].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-line bg-card p-3"><dd className="font-display text-2xl font-extrabold tabular-nums">{v}</dd><dt className="text-xs text-muted-foreground">{k}</dt></div>
            ))}
          </dl>
          <dl className="divide-y divide-line rounded-xl border border-line bg-card text-sm">
            <div className="flex justify-between px-4 py-3"><dt className="text-muted-foreground">Quoted</dt><dd className="font-medium tabular-nums">{inr(d.quotation_total)}</dd></div>
            <div className="flex justify-between px-4 py-3"><dt className="text-muted-foreground">Ordered</dt><dd className="font-medium tabular-nums">{inr(d.order_total)}</dd></div>
          </dl>
          <Bars title="By status" items={d.by_status} total={d.lead_count} />
          <Bars title="By lead source" items={d.by_source} total={d.lead_count} />
          <Bars title="By salesperson" items={d.by_manager} total={d.lead_count} />
        </div>
      )}
    </Sheet>
  );
}

function EventDialog({ event, onClose }: { event: EventSummary | null; onClose(): void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const subBrands = useQuery({ queryKey: ["sub-brands", "events"], enabled: !event, queryFn: () => get<AdminSubBrand[]>("/sub-brands", { is_active: true }) });
  const [name, setName] = useState(event?.name ?? "");
  const [venue, setVenue] = useState(event?.venue ?? "");
  const [from, setFrom] = useState(event?.starts_on ?? "");
  const [to, setTo] = useState(event?.ends_on ?? "");
  const [open, setOpen] = useState(event?.is_active ?? true);
  const [sb, setSb] = useState("");
  const [err, setErr] = useState("");
  const only = subBrands.data?.length === 1 ? subBrands.data[0].id : "";
  const subBrandId = sb || only;
  const save = useMutation({
    mutationFn: async () => {
      const body = { name, venue: venue.trim() || null, starts_on: from || null, ends_on: to || null };
      if (event) await api.patch(`/events/${event.id}`, { ...body, is_active: open });
      else await api.post("/events", { ...body, sub_brand_id: subBrandId });
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["events"] }); toast.success(event ? "Event updated" : "Event created"); onClose(); },
    onError: (e: ApiError) => setErr(Object.values(e.fields)[0] ?? e.message),
  });
  const dateCls = "min-h-11 w-full rounded-full border border-line bg-ground px-4 text-sm text-ink shadow-xs transition-colors hover:border-field focus:border-brand focus:bg-card focus:outline-none focus:ring-4 focus:ring-brand/12";
  return (
    <Dialog open onClose={onClose} title={event ? "Edit event" : "New event"} description={event?.sub_brand.name ?? "Leads from the event are counted together."}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setErr(""); save.mutate(); }}>
        {!event && (
          <Combobox label="Sub-brand" value={subBrandId} onChange={setSb} loading={subBrands.isLoading} placeholder="Choose a sub-brand"
            options={(subBrands.data ?? []).map((s) => ({ value: s.id, label: s.name, group: s.brand.name }))} />
        )}
        <Input label="Event name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="e.g. Home Expo 2026" required autoFocus />
        <Input label="Venue (optional)" value={venue} onChange={(e) => setVenue(e.target.value)} maxLength={200} />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-2 text-sm font-medium">Starts (optional)<input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={dateCls} /></label>
          <label className="flex flex-col gap-2 text-sm font-medium">Ends (optional)<input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={dateCls} /></label>
        </div>
        {event && (
          <div className="flex items-center justify-between gap-4 rounded-xl border border-line px-4 py-3">
            <div><p className="text-sm font-medium">Open for new leads</p><p className="text-xs text-muted-foreground">Closed events keep their leads but can't be chosen for new ones.</p></div>
            <Switch checked={open} onChange={setOpen} label="Open for new leads" />
          </div>
        )}
        {err && <Alert tone="error">{err}</Alert>}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.isPending} disabled={name.trim().length < 2 || (!event && !subBrandId)}>Save</Button>
        </div>
      </form>
    </Dialog>
  );
}
