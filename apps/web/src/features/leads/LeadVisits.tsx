import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserCheck } from "lucide-react";
import { useState } from "react";
import { Button, Combobox, Input, useToast } from "../../components/ui";
import { api, ApiError, get } from "../../lib/api";
import { fmtDateTime } from "../../lib/utils";
import type { Lead, ManagerOption, Visit } from "../../types/api";
import { useAuth } from "../auth/AuthContext";

/** Records when the customer visited or was attended to, and by which team member. Newest first. */
export function LeadVisits({ lead, onChanged }: { lead: Lead; onChanged(l: Lead): void }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const key = ["leads", "visits", lead.id];
  const visits = useQuery({ queryKey: key, queryFn: () => get<Visit[]>(`/leads/${lead.id}/visits`) });
  const team = useQuery({ queryKey: ["managers", lead.sub_brand.id], queryFn: () => get<ManagerOption[]>(`/sub-brands/${lead.sub_brand.id}/managers`) });
  const [by, setBy] = useState("");
  const [note, setNote] = useState("");
  const record = useMutation({
    mutationFn: async () => (await api.post<{ data: Visit }>(`/leads/${lead.id}/visits`, {
      ...(by && { attended_by_id: by }), ...(note.trim() && { note: note.trim() }),
    })).data.data,
    onSuccess: (v) => {
      setNote(""); setBy("");
      toast.success("Visit recorded");
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ["leads"] });
      onChanged({ ...lead, attended_by: v.attended_by });
    },
    onError: (e: ApiError) => toast.error(Object.values(e.fields ?? {})[0] ?? e.message),
  });
  // The server records the signed-in person when they work this sub-brand, and the assigned manager otherwise.
  const own = user?.role === "manager" || user?.role === "sub_brand_admin";
  return (
    <section aria-label="Visits" className="space-y-3">
      <h3 className="text-xs font-semibold tracking-[0.08em] text-field uppercase">Visits</h3>
      <form className="space-y-3 rounded-xl border border-line bg-card p-4" onSubmit={(e) => { e.preventDefault(); record.mutate(); }}>
        <p className="text-sm text-muted-foreground">Log it each time {lead.full_name.split(" ")[0]} comes in or is attended to.</p>
        <Combobox label="Attended by" value={by} onChange={setBy} allLabel={own ? "Me" : "The assigned manager"} loading={team.isLoading}
          options={(team.data ?? []).map((m) => ({ value: m.id, label: m.full_name, group: m.store ? `${m.store} store` : "No store set" }))} />
        <Input label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="e.g. Saw the window samples" />
        <Button type="submit" size="sm" loading={record.isPending}><UserCheck className="size-4" aria-hidden />Record visit</Button>
      </form>
      {!!visits.data?.length && (
        <ul className="divide-y divide-line rounded-xl border border-line bg-card text-sm">
          {visits.data.map((v) => (
            <li key={v.id} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium">{v.attended_by.full_name}</span>
                <time className="shrink-0 text-xs text-muted-foreground tabular-nums" dateTime={v.visited_at}>{fmtDateTime(v.visited_at)}</time>
              </div>
              {v.note && <p className="mt-1 break-words text-muted-foreground">{v.note}</p>}
              {v.recorded_by.id !== v.attended_by.id && <p className="mt-1 text-xs text-muted-foreground">Recorded by {v.recorded_by.full_name}</p>}
            </li>
          ))}
        </ul>
      )}
      {visits.isError && <p role="alert" className="text-sm font-medium text-danger">Couldn't load visits.</p>}
    </section>
  );
}
