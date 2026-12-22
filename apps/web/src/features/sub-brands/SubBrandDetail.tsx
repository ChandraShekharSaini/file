import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRightLeft, ArrowUpRight } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { IdentityForm } from "../../components/IdentityForm";
import { Badge, BrandMark, Button, Card, CardHeader, EmptyState, Skeleton, StatusBadge, Switch, useToast } from "../../components/ui";
import { api, ApiError, get } from "../../lib/api";
import { atLeast, ROLE_LABEL } from "../../lib/roles";
import { fmtDateTime, initials } from "../../lib/utils";
import type { AdminSubBrand, Lead, Page, User } from "../../types/api";
import { useAuth } from "../auth/AuthContext";
import { AssignDialog } from "./SubBrands";
import { LocationsCard } from "./LocationsCard";
import { useState } from "react";

/** One sub-brand in full: edit its details, see who works on it and its latest check-ins. */
export default function SubBrandDetail() {
  const { id } = useParams();
  const qc = useQueryClient(); const toast = useToast(); const nav = useNavigate();
  const { user } = useAuth();
  const isAdmin = atLeast(user, "admin");
  const [assigning, setAssigning] = useState(false);
  const subs = useQuery({ queryKey: ["sub-brands", "admin"], queryFn: () => get<AdminSubBrand[]>("/sub-brands") });
  const sb = subs.data?.find((x) => x.id === id);
  const team = useQuery({ queryKey: ["users", "sub-brand", id], enabled: !!sb, retry: false, queryFn: () => get<User[]>("/users", { sub_brand_id: id }) });
  const recent = useQuery({ queryKey: ["leads", "recent", id], enabled: !!sb, queryFn: () => get<Page<Lead>>("/leads", { sub_brand_id: id, page: 1, page_size: 5 }) });
  const toggle = useMutation({
    mutationFn: (s: AdminSubBrand) => api.patch(`/sub-brands/${s.id}/status`, { is_active: !s.is_active }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["sub-brands"] }); toast.success("Sub-brand updated"); },
    onError: (e: ApiError) => toast.error(e.message),
  });

  const back = isAdmin
    ? <Link to="/sub-brands" className="btn btn-ghost -ml-2 self-start"><ArrowLeft className="size-4" aria-hidden />All sub-brands</Link>
    : <Link to="/dashboard" className="btn btn-ghost -ml-2 self-start"><ArrowLeft className="size-4" aria-hidden />Dashboard</Link>;

  if (subs.isLoading) return <><div>{back}</div><Card className="space-y-4 p-card"><Skeleton className="h-14 w-72" /><Skeleton className="h-20 w-full" /><Skeleton className="h-40 w-full" /></Card></>;
  if (!sb) return <><div>{back}</div><Card><EmptyState title="Sub-brand not found" text="It may have been removed, or you don't have access to it." action={<Button onClick={() => nav(isAdmin ? "/sub-brands" : "/dashboard")}>Go back</Button>} /></Card></>;

  const stats: [string, string][] = [
    ["Check-ins", sb.lead_count.toLocaleString()], ["Owner", sb.assignee.full_name], ["Brand", sb.brand.name], ["Team members", team.data ? String(team.data.length) : "-"],
  ];

  return (
    <>
      <div>{back}</div>

      <Card>
        <div className="flex flex-wrap items-start gap-4 p-card">
          <BrandMark name={sb.name} logoUrl={sb.logo_url} bg={sb.logo_bg} className="size-16 rounded-2xl text-2xl" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3"><h1>{sb.name}</h1>
              {sb.usable ? <StatusBadge active /> : <Badge tone={sb.is_active ? "danger" : "neutral"}>{sb.is_active ? "Unavailable" : "Inactive"}</Badge>}</div>
            <p className="mt-1 max-w-prose text-sm text-muted-foreground">{sb.description || `Part of ${sb.brand.name}.`}</p>
          </div>
          {isAdmin && (
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex min-h-11 items-center gap-3 text-sm font-medium">
                {sb.is_active ? "Active" : "Inactive"}
                <Switch checked={sb.is_active} label={`${sb.is_active ? "Deactivate" : "Activate"} ${sb.name}`} onChange={() => toggle.mutate(sb)} disabled={toggle.isPending} loading={toggle.isPending} />
              </label>
              <Button variant="outline" size="sm" onClick={() => setAssigning(true)}><ArrowRightLeft className="size-4" />Reassign owner</Button>
            </div>
          )}
        </div>
        {!sb.usable && <p className="border-t border-line bg-tint px-4 py-3 text-sm text-deep sm:px-6">
          {!sb.is_active ? "This sub-brand is inactive, so visitors can't check in to it." : !sb.brand_is_active ? "Its brand is inactive, so visitors can't check in." : "The owner is inactive. Reassign an active owner so visitors can check in."}</p>}
        <dl className="grid grid-cols-2 border-t border-line bg-ground/60 lg:grid-cols-4 [&>*]:border-b [&>*]:border-line lg:[&>*]:border-b-0 [&>*:not(:nth-child(2n))]:border-r lg:[&>*:not(:last-child)]:border-r">
          {stats.map(([k, v]) => (
            <div key={k} className="min-w-0 px-4 py-4 sm:px-6">
              <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{k}</dt>
              <dd className="mt-1 truncate font-display text-xl font-extrabold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <div className="grid items-start gap-(--page-gap) xl:grid-cols-[minmax(0,1fr)_24rem]">
        <IdentityForm key={`${sb.id}:${sb.name}:${sb.logo_url}:${sb.logo_bg}:${sb.description}`} title="Edit details" label="Sub-brand" endpoint={`/sub-brands/${sb.id}`}
          name={sb.name} logoUrl={sb.logo_url} logoBg={sb.logo_bg} description={sb.description} invalidate={[["sub-brands"], ["public-sub-brands"]]} nameHint={`Part of ${sb.brand.name}. Visitors pick it by this name at check-in.`}
          preview={({ name, logo, bg }) => (
            <div className="flex items-center gap-4 rounded-2xl border-2 border-brand bg-tint p-4">
              <BrandMark name={name} logoUrl={logo} bg={bg} className="size-12 text-base" />
              <span className="min-w-0"><span className="block truncate font-display text-base font-bold">{name}</span><span className="block truncate text-sm text-muted-foreground">{sb.brand.name}</span></span>
            </div>)} />

        <div className="space-y-(--page-gap)">
          <LocationsCard sb={sb} />

          <Card>
            <CardHeader title="Team" description="Owner and people on this sub-brand" />
            <ul className="divide-y divide-line">
              <li className="flex items-center gap-3 px-4 py-3 sm:px-6">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-tint font-display text-sm font-bold text-deep" aria-hidden>{initials(sb.assignee.full_name)}</span>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{sb.assignee.full_name}</span><span className="block text-xs text-muted-foreground">Owner</span></span>
                {!sb.assignee.is_active && <Badge>Inactive</Badge>}
              </li>
              {team.data?.filter((u) => u.id !== sb.assignee.id).map((u) => (
                <li key={u.id} className="flex items-center gap-3 px-4 py-3 sm:px-6">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ground font-display text-sm font-bold text-muted-foreground ring-1 ring-line ring-inset" aria-hidden>{initials(u.full_name)}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{u.full_name}</span><span className="block text-xs text-muted-foreground">{ROLE_LABEL[u.role]}</span></span>
                  {!u.is_active && <Badge>Inactive</Badge>}
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Latest check-ins" action={<Link to="/check-ins" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand hover:underline">All<ArrowUpRight className="size-4" aria-hidden /></Link>} />
            {recent.isLoading ? <div className="p-4"><Skeleton className="h-24 w-full" /></div> : !recent.data?.items.length ? <EmptyState title="No check-ins yet" /> : (
              <ul className="divide-y divide-line">
                {recent.data.items.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
                    <span className="min-w-0"><span className="block truncate font-medium">{l.full_name}</span><span className="block truncate text-xs text-muted-foreground">{l.reason}</span></span>
                    <time className="shrink-0 text-xs text-muted-foreground" dateTime={l.created_at}>{fmtDateTime(l.created_at)}</time>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {assigning && <AssignDialog sb={sb} onClose={() => setAssigning(false)} />}
    </>
  );
}
