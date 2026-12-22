import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { useId, useState } from "react";
import { Alert, Badge, Button, Combobox, Dialog, useToast } from "../../components/ui";
import { api, ApiError, get } from "../../lib/api";
import type { AdminSubBrand, EventSummary, ImportResult } from "../../types/api";
import { fileSize } from "./FileDrop";

const MAX_BYTES = 2 * 1024 * 1024;
const TEMPLATE = [
  "Name,Phone,Alternate Phone,Email,Location,Lead Source,Customer Type,Project Stage,Product,Store,Notes",
  "Asha Rao,+91 98765 43210,+91 91234 56789,asha@example.com,Surat,Referral,New,Planning,Windows,,Wants 3 windows. Site visit first Saturday",
].join("\n");

const downloadTemplate = () => {
  const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/csv" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: "leads-template.csv" });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** Bulk-adds customers from a CSV or Excel file. The file is checked first (nothing is saved), then imported. */
export function ImportLeads() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}><Upload className="size-4" aria-hidden />Import</Button>
      {open && <ImportDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function ImportDialog({ onClose }: { onClose(): void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const fileId = useId();
  const subBrands = useQuery({ queryKey: ["sub-brands", "staff-form"], queryFn: async () => (await get<AdminSubBrand[]>("/sub-brands")).filter((s) => s.usable) });
  const [sb, setSb] = useState("");
  const [eventId, setEventId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");
  const only = subBrands.data?.length === 1 ? subBrands.data[0].id : "";
  const subBrandId = sb || only;
  const events = useQuery({ queryKey: ["events", "open", subBrandId], enabled: !!subBrandId,
    queryFn: () => get<EventSummary[]>("/events", { sub_brand_id: subBrandId, is_active: true }) });

  const run = useMutation({
    mutationFn: async (dry: boolean) => (await api.post<{ data: ImportResult }>("/leads/import", file, {
      params: { sub_brand_id: subBrandId, ...(eventId && { event_id: eventId }), dry_run: dry },
      headers: { "Content-Type": "application/octet-stream" },
    })).data.data,
    onSuccess: (r) => {
      setResult(r); setError("");
      if (!r.dry_run) {
        toast.success(`${r.created} ${r.created === 1 ? "customer" : "customers"} added`);
        for (const k of ["leads", "events", "sub-brands", "managers", "dashboard"]) void qc.invalidateQueries({ queryKey: [k] });
      }
    },
    onError: (e: ApiError) => setError(e.message),
  });
  const changed = () => { setResult(null); setError(""); };
  const pick = (f: File | undefined) => {
    changed();
    if (f && f.size > MAX_BYTES) { setFile(null); setError("That file is over 2 MB. Split it into smaller files."); return; }
    setFile(f ?? null);
  };
  const saved = result && !result.dry_run;

  return (
    <Dialog open onClose={onClose} wide title="Import customers" description="Add many customers at once from an Excel (.xlsx) or CSV file.">
      <div className="space-y-4">
        <Combobox label="Sub-brand" value={subBrandId} onChange={(v) => { setSb(v); setEventId(""); changed(); }} loading={subBrands.isLoading} placeholder="Choose a sub-brand"
          hint="Customers are shared out among its managers like any other check-in." options={(subBrands.data ?? []).map((s) => ({ value: s.id, label: s.name, group: s.brand.name }))} />
        {!!events.data?.length && (
          <Combobox label="Event (optional)" value={eventId} onChange={(v) => { setEventId(v); changed(); }} allLabel="Not from an event"
            options={events.data.map((e) => ({ value: e.id, label: e.name }))} />
        )}
        <div className="space-y-2">
          <label htmlFor={fileId} className="text-sm font-medium">File</label>
          <input id={fileId} type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }}
            className="block w-full cursor-pointer rounded-xl border border-dashed border-line bg-ground p-3 text-sm file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-tint file:px-4 file:py-2 file:font-semibold file:text-deep" />
          {file && <p className="flex items-center gap-2 text-sm text-muted-foreground"><FileSpreadsheet className="size-4" aria-hidden />{file.name} ({fileSize(file.size)})</p>}
          <p className="text-xs text-muted-foreground">
            The first row names the columns. <strong>Name</strong> and <strong>Phone</strong> are needed; Email, Alternate Phone, Location, Lead Source, Customer Type, Project Stage,
            Product, Store, Reason and Notes are optional. Put several phone numbers in one cell separated by commas. Up to 500 rows. A customer who is already in the sub-brand (same phone or email) is skipped.{" "}
            <button type="button" onClick={downloadTemplate} className="link inline-flex items-center gap-1"><Download className="size-3.5" aria-hidden />Download a template</button>
          </p>
        </div>

        {error && <Alert tone="error">{error}</Alert>}

        {result && (
          <div className="space-y-3" aria-live="polite">
            <div className="grid grid-cols-3 gap-3 text-center">
              {[[result.dry_run ? "Will be added" : "Added", result.created], ["Skipped", result.skipped], ["Need fixing", result.failed]].map(([k, v]) => (
                <div key={k} className="rounded-xl border border-line bg-card p-3"><p className="font-display text-2xl font-extrabold tabular-nums">{v}</p><p className="text-xs text-muted-foreground">{k}</p></div>
              ))}
            </div>
            {result.problems.length > 0 && (
              <div className="max-h-56 overflow-y-auto rounded-xl border border-line">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-ground text-xs uppercase text-muted-foreground"><tr><th className="px-3 py-2">Row</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">What happened</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {result.problems.map((p) => (
                      <tr key={p.row}><td className="px-3 py-2 tabular-nums">{p.row}</td><td className="px-3 py-2">{p.name || "-"}</td>
                        <td className="px-3 py-2"><Badge tone={p.outcome === "error" ? "danger" : "neutral"}>{p.outcome === "error" ? "Not valid" : "Skipped"}</Badge> {p.message}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {result.dry_run && result.failed > 0 && result.created > 0 && <p className="text-sm text-muted-foreground">Rows that need fixing are left out. Fix them in the file and upload again later, or import the rest now.</p>}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>{saved ? "Done" : "Cancel"}</Button>
          {!saved && (result?.dry_run && result.created > 0
            ? <Button loading={run.isPending} onClick={() => run.mutate(false)}>Import {result.created} {result.created === 1 ? "customer" : "customers"}</Button>
            : <Button loading={run.isPending} disabled={!file || !subBrandId} onClick={() => run.mutate(true)}>Check file</Button>)}
        </div>
      </div>
    </Dialog>
  );
}
