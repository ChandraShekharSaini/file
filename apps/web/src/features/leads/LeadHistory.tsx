import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Download, Eye, Mail, Phone, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Badge, Button, Card, EmptyState, Combobox, PageHeader, FilterChips, RowActions, FilterPopover, PanelField, Pagination, SearchField, Table, useToast, TableSkeleton, Td, Th } from "../../components/ui";
import { apiUrl, get } from "../../lib/api";
import { CHANNEL_LABEL, CUSTOMER_TYPE_LABEL, LEAD_SOURCES, PRODUCT_CATEGORIES, PROJECT_STAGES, STATUS_LABEL, labelOptions, storeNames, toOptions } from "../../lib/lead-options";
import { atLeast } from "../../lib/roles";
import { initials } from "../../lib/utils";
import type { AdminSubBrand, EventSummary, Lead, Page, User } from "../../types/api";
import { useAuth } from "../auth/AuthContext";
import { ImportLeads } from "./ImportLeads";
import { LeadSheet, RepeatBadge } from "./LeadSheet";

const PAGE_SIZE = 15;
const EMPTY = { event: "", store: "", subBrand: "", manager: "", from: "", to: "", visitor: "", status: "", channel: "", source: "", customer: "", stage: "", category: "" };
type Applied = typeof EMPTY;
const VISITOR_OPTIONS = [{ value: "repeat", label: "Repeat visitors" }, { value: "first", label: "First-time visitors" }];
/** Filters that are a plain choice from a list. */
const FIXED_CHOICES = [
  { key: "status", label: "Status", all: "Any status", options: labelOptions(STATUS_LABEL) },
  { key: "channel", label: "Type", all: "Walk-ins and phone", options: labelOptions(CHANNEL_LABEL) },
  { key: "source", label: "Lead source", all: "Any source", options: toOptions(LEAD_SOURCES) },
  { key: "customer", label: "Customer type", all: "New and existing", options: labelOptions(CUSTOMER_TYPE_LABEL) },
  { key: "stage", label: "Project stage", all: "Any stage", options: toOptions(PROJECT_STAGES) },
  { key: "category", label: "Product", all: "Any product", options: toOptions(PRODUCT_CATEGORIES) },
] as const;

export default function LeadHistory() {
  const { user } = useAuth();
  const canFilterManager = atLeast(user, "sub_brand_admin");
  const isManager = user?.role === "manager";
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [search, setSearch] = useState(params.get("q") ?? "");
  // The dashboard's "View all" carries its store choice across as ?store=
  const [applied, setApplied] = useState<Applied>(() => ({ ...EMPTY, store: params.get("store") ?? "", event: params.get("event") ?? "" }));
  const [sort, setSort] = useState<"desc" | "asc">("desc");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Lead | null>(null);
  const [draft, setDraft] = useState<Applied>(EMPTY);

  // A search sent from the top bar arrives as ?q=...
  useEffect(() => { const v = params.get("q"); if (v !== null) setQ(v); }, [params]);

  // Debounced search-as-you-type
  useEffect(() => { const t = setTimeout(() => { setSearch(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);

  const { subBrand, manager, from, to, visitor } = applied;
  const filters = {
    q: search || undefined, sub_brand_id: subBrand || undefined, assigned_user_id: manager || undefined,
    // start of the first day and (exclusive) start of the day after the last, both in the viewer's timezone
    date_from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
    date_to: to ? new Date(new Date(`${to}T00:00:00`).getTime() + 864e5).toISOString() : undefined,
    repeat: visitor === "repeat" ? true : visitor === "first" ? false : undefined,
    event_id: applied.event || undefined, store: applied.store || undefined, status: applied.status || undefined, channel: applied.channel || undefined, lead_source: applied.source || undefined,
    customer_type: applied.customer || undefined, project_stage: applied.stage || undefined, product_category: applied.category || undefined,
    sort,
  };
  const leads = useQuery({
    queryKey: ["leads", filters, page],
    queryFn: () => get<Page<Lead>>("/leads", { ...filters, page, page_size: PAGE_SIZE }),
    placeholderData: (p) => p,
  });
  const subBrands = useQuery({ queryKey: ["sub-brands", "filter"], queryFn: () => get<AdminSubBrand[]>("/sub-brands") });
  const events = useQuery({ queryKey: ["events", "list", "all"], queryFn: () => get<EventSummary[]>("/events") });
  const managers = useQuery({ queryKey: ["users", "manager"], enabled: canFilterManager, queryFn: () => get<User[]>("/users", { role: "manager" }) });

  // Store names come from the sub-brands this user can see.
  const CHOICES = [{ key: "store" as const, label: "Store", all: "All stores", options: toOptions(storeNames(subBrands.data ?? [])) }, ...FIXED_CHOICES];

  const filterCount = Object.values(applied).filter(Boolean).length;
  const active = filterCount + (search ? 1 : 0);
  const set = (patch: Partial<Applied>) => { setApplied((x) => ({ ...x, ...patch })); setPage(1); };
  const clear = () => { setQ(""); setSearch(""); set(EMPTY); };
  // `false` is a real value (first-time visitors), so only drop what is truly unset.
  const exportUrl = apiUrl(`/reports/leads/export?${new URLSearchParams(
    Object.entries(filters).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]))}`);
  const [exporting, setExporting] = useState(false);
  const toast = useToast();
  /** Fetch the file first so the button can show progress, then hand it to the browser as a download. */
  const runExport = async () => {
    setExporting(true);
    try {
      const res = await fetch(exportUrl, { credentials: "include" });
      if (!res.ok) throw new Error("Export failed");
      const url = URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement("a"), { href: url, download: "check-ins.csv" });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success("Export ready");
    } catch { toast.error("Couldn't export check-ins. Please try again."); }
    finally { setExporting(false); }
  };
  const cols = isManager ? 8 : 9;

  const dateCls = "min-h-11 w-full rounded-full border border-line bg-ground px-4 text-sm text-ink shadow-xs transition-colors hover:border-field focus:border-brand focus:bg-card focus:outline-none focus:ring-4 focus:ring-brand/12";
  const applyFilters = () => { setApplied(draft); setPage(1); };
  const day = (v: string) => new Date(`${v}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const chips = [
    subBrand && { key: "sb", label: subBrands.data?.find((x) => x.id === subBrand)?.name ?? "Sub-brand", remove: () => set({ subBrand: "" }) },
    manager && { key: "mg", label: managers.data?.find((u) => u.id === manager)?.full_name ?? "Manager", remove: () => set({ manager: "" }) },
    (from || to) && { key: "dt", label: from && to ? `${day(from)} to ${day(to)}` : from ? `From ${day(from)}` : `Until ${day(to)}`, remove: () => set({ from: "", to: "" }) },
    applied.event && { key: "ev", label: events.data?.find((x) => x.id === applied.event)?.name ?? "Event", remove: () => set({ event: "" }) },
    visitor && { key: "vt", label: VISITOR_OPTIONS.find((o) => o.value === visitor)?.label ?? "Visitors", remove: () => set({ visitor: "" }) },
    ...CHOICES.map((c) => applied[c.key] && { key: c.key, label: c.options.find((o) => o.value === applied[c.key])?.label ?? c.label, remove: () => set({ [c.key]: "" }) }),
    search && { key: "q", label: `"${search}"`, remove: () => { setQ(""); setSearch(""); setPage(1); } },
  ].filter(Boolean) as { key: string; label: string; remove: () => void }[];
  const total = leads.data?.total;

  return (
    <>
      <PageHeader title={isManager ? "My check-ins" : "Check-ins"}
        description={total === undefined ? "Search, filter and export check-ins." : `${total.toLocaleString()} ${total === 1 ? "check-in" : "check-ins"}${active ? " match your filters" : " in total"}. Search, filter and export.`}
        action={<div className="flex flex-wrap gap-2">
          <Link to="/check-ins/new" className="btn btn-primary"><Plus className="size-4" aria-hidden />New check-in</Link>
          {atLeast(user, "sub_brand_admin") && <ImportLeads />}
          <Button variant="secondary" loading={exporting} onClick={() => void runExport()}><Download className="size-4" aria-hidden />{exporting ? "Preparing…" : "Export CSV"}</Button>
        </div>} />

      <Card className="overflow-hidden">
        <div data-tour="leads-toolbar" className="border-b border-line" role="search">
          <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
            <SearchField value={q} onChange={setQ} label="Search check-ins" placeholder="Search name, email or phone" />
            <FilterPopover count={filterCount} onOpen={() => setDraft(applied)} onApply={applyFilters} onReset={() => setDraft(EMPTY)}
              resetDisabled={!Object.values(draft).some(Boolean)}>
              <PanelField label="Sub-brand">
                <Combobox ariaLabel="Filter by sub-brand" size="default" className="w-full" value={draft.subBrand} onChange={(v) => setDraft((d) => ({ ...d, subBrand: v }))} allLabel="All sub-brands"
                  options={subBrands.data?.map((x) => ({ value: x.id, label: x.name, group: x.brand.name, display: `${x.name} · ${x.brand.name}` })) ?? []} />
              </PanelField>
              {canFilterManager && (
                <PanelField label="Manager">
                  <Combobox ariaLabel="Filter by manager" size="default" className="w-full" value={draft.manager} onChange={(v) => setDraft((d) => ({ ...d, manager: v }))} allLabel="All managers"
                    options={managers.data?.map((u) => ({ value: u.id, label: u.full_name })) ?? []} />
                </PanelField>
              )}
              {!!events.data?.length && (
                <PanelField label="Event">
                  <Combobox ariaLabel="Filter by event" size="default" className="w-full" value={draft.event} onChange={(v) => setDraft((d) => ({ ...d, event: v }))} allLabel="All events"
                    options={events.data.map((x) => ({ value: x.id, label: x.name, group: x.sub_brand.name }))} />
                </PanelField>
              )}
              <PanelField label="Visitors">
                <Combobox ariaLabel="Filter by visitor type" size="default" className="w-full" value={draft.visitor} onChange={(v) => setDraft((d) => ({ ...d, visitor: v }))} allLabel="All visitors" options={VISITOR_OPTIONS} />
              </PanelField>
              <div className="grid grid-cols-2 gap-3">
                {CHOICES.map((c) => (
                  <PanelField key={c.key} label={c.label}>
                    <Combobox ariaLabel={`Filter by ${c.label.toLowerCase()}`} size="default" className="w-full min-w-0" value={draft[c.key]} onChange={(v) => setDraft((d) => ({ ...d, [c.key]: v }))} allLabel={c.all} options={[...c.options]} />
                  </PanelField>
                ))}
                <PanelField label="From"><input type="date" value={draft.from} max={draft.to || undefined} onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))} className={dateCls} /></PanelField>
                <PanelField label="To"><input type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))} className={dateCls} /></PanelField>
              </div>
            </FilterPopover>
          </div>
          <FilterChips chips={chips} onClear={clear} />
        </div>

        <Table tour="leads-table" label="Check-ins" min="64rem" busy={leads.isFetching && !leads.isLoading}>
          <thead><tr>
            <Th>Visitor</Th>
            <Th>Phone</Th>
            <Th>Sub-brand</Th>
            <Th>Assigned to</Th>
            <Th>Status</Th>
            {!isManager && <Th>Registered by</Th>}
            <Th>Reference</Th>
            <Th aria-sort={sort === "desc" ? "descending" : "ascending"}>
              <button className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-ink" onClick={() => setSort(sort === "desc" ? "asc" : "desc")}
                aria-label={`Sort by date, currently ${sort === "desc" ? "newest" : "oldest"} first`}>
                Date{sort === "desc" ? <ArrowDown className="size-3.5 text-brand" aria-hidden /> : <ArrowUp className="size-3.5 text-brand" aria-hidden />}
              </button>
            </Th>
            <Th><span className="sr-only">Actions</span></Th>
          </tr></thead>
          {leads.isLoading ? <TableSkeleton cols={cols} /> : (
            <tbody>
              {leads.data?.items.map((l) => {
                const d = new Date(l.created_at);
                return (
                  <tr key={l.id} tabIndex={0} aria-label={`View check-in for ${l.full_name}`}
                    className="group cursor-pointer"
                    data-flag={l.repeat_count ? "repeat" : undefined}
                    onClick={() => setSelected(l)} onKeyDown={(e) => { if (e.key === "Enter") setSelected(l); }}>
                    <Td><div className="flex items-center gap-3">
                      {l.has_photo ? <img src={apiUrl(`/leads/${l.id}/photo`)} alt="" loading="lazy" className="size-10 shrink-0 rounded-full object-cover" />
                        : <span className="grid size-10 shrink-0 place-items-center rounded-full bg-tint font-display text-sm font-bold text-deep">{initials(l.full_name)}</span>}
                      <div className="min-w-0"><p className="flex items-center gap-2 font-semibold text-ink"><span className="truncate">{l.full_name}</span>{!!l.repeat_count && <RepeatBadge n={l.repeat_count} />}</p>
                        <p className="truncate text-xs text-muted-foreground">{l.email ?? "No email"}</p>
                        </div></div></Td>
                    <Td className="tabular-nums">{l.phone}{!!l.extra_phones.length && <p className="text-xs text-muted-foreground" title={l.extra_phones.join(", ")}>+{l.extra_phones.length} more</p>}</Td>
                    <Td><p className="font-medium">{l.sub_brand.name}</p><p className="text-xs text-muted-foreground">{l.store ? `${l.brand.name} · ${l.store}` : l.brand.name}</p>{l.event && <p className="text-xs font-medium text-brand">{l.event.name}</p>}</Td>
                    <Td ><span className="inline-flex items-center gap-2">
                      <span className="grid size-6 place-items-center rounded-full bg-ground font-display text-xs font-bold text-muted-foreground ring-1 ring-line ring-inset">{initials(l.assigned_manager.full_name)}</span>
                      {l.assigned_manager.full_name}</span>
                      {l.attended_by && <p className="mt-1 text-xs text-muted-foreground">Attended by {l.attended_by.full_name}</p>}
                      {l.assignment_method === "previous_unavailable" && <p className="mt-1 text-xs font-semibold text-danger">Needs a manager</p>}</Td>
                    <Td>{l.status ? <Badge tone={l.status === "new" ? "info" : "neutral"}>{STATUS_LABEL[l.status]}</Badge> : <span className="text-xs text-muted-foreground">Not tracked</span>}
                      {l.channel === "phone" && <p className="mt-1 text-xs text-muted-foreground">Phone enquiry</p>}</Td>
                    {!isManager && <Td >{l.registered_by?.full_name ?? <Badge>Public form</Badge>}</Td>}
                    <Td ><span className="rounded-ctl bg-ground px-2 py-1 text-xs font-semibold tracking-wide text-muted-foreground tabular-nums ring-1 ring-line ring-inset">{l.id.slice(0, 8).toUpperCase()}</span></Td>
                    <Td ><p className="font-medium tabular-nums">{d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">{d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</p></Td>
                    <Td className="w-16 text-right"><RowActions label={`Actions for ${l.full_name}`} items={[
                      { label: "View details", icon: Eye, onSelect: () => setSelected(l) },
                      { label: "Call", icon: Phone, href: `tel:${l.phone}` },
                      ...(l.email ? [{ label: "Email", icon: Mail, href: `mailto:${l.email}` }] : []),
                    ]} /></Td>
                  </tr>
                );
              })}
            </tbody>
          )}
        </Table>
        {leads.isError && <EmptyState title="Couldn't load check-ins" text={(leads.error as Error).message} action={<Button onClick={() => leads.refetch()}>Retry</Button>} />}
        {leads.data?.items.length === 0 && <EmptyState title="No check-ins found" text={active ? "Try changing or clearing your filters." : "Check-ins will appear here once visitors check in."} action={active ? <Button variant="outline" onClick={clear}>Clear filters</Button> : undefined} />}
        <Pagination page={page} pageSize={PAGE_SIZE} total={leads.data?.total ?? 0} onPage={setPage} />
      </Card>

      <LeadSheet lead={selected} items={leads.data?.items ?? []} onSelect={setSelected} onClose={() => setSelected(null)} />
    </>
  );
}

