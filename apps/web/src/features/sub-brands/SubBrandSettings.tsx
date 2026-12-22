import { useQuery } from "@tanstack/react-query";
import { Fragment } from "react";
import { Button, BrandMark, Card, EmptyState, PageHeader, Skeleton } from "../../components/ui";
import { IdentityForm } from "../../components/IdentityForm";
import { get } from "../../lib/api";
import type { AdminSubBrand } from "../../types/api";
import { LocationsCard } from "./LocationsCard";

/** Sub-brand admins edit the name and logo of the sub-brands they run. */
export default function SubBrandSettings() {
  const subs = useQuery({ queryKey: ["sub-brands", "admin"], queryFn: () => get<AdminSubBrand[]>("/sub-brands") });
  return (
    <>
      <PageHeader title="Sub-brand settings" description="Change your sub-brand's name, logo and store locations. Visitors see them at check-in." />
      {subs.isLoading && <Card className="space-y-4 p-card"><Skeleton className="h-10 w-64" /><Skeleton className="h-24 w-full" /></Card>}
      {subs.isError && <Card><EmptyState title="Couldn't load your sub-brand" text={(subs.error as Error).message} action={<Button onClick={() => subs.refetch()}>Retry</Button>} /></Card>}
      {subs.data?.length === 0 && <Card><EmptyState title="No sub-brand assigned" text="Ask your brand admin to assign you to a sub-brand." /></Card>}
      {subs.data?.map((s) => (
        <Fragment key={s.id}>
        <IdentityForm key={`${s.id}:${s.name}:${s.logo_url}:${s.logo_bg}`} title={subs.data.length > 1 ? s.name : "Name and logo"} label="Sub-brand" endpoint={`/sub-brands/${s.id}`}
          name={s.name} logoUrl={s.logo_url} logoBg={s.logo_bg} invalidate={[["sub-brands"], ["public-sub-brands"]]} nameHint={`Part of ${s.brand.name}. Visitors pick it by this name at check-in.`}
          preview={({ name, logo, bg }) => (
            <div className="flex items-center gap-4 rounded-2xl border-2 border-brand bg-tint p-4">
              <BrandMark name={name} logoUrl={logo} bg={bg} className="size-12 text-base" />
              <span className="min-w-0"><span className="block truncate font-display text-base font-bold">{name}</span><span className="block truncate text-sm text-muted-foreground">{s.brand.name}</span></span>
            </div>)} />
        <LocationsCard sb={s} title={subs.data.length > 1 ? `${s.name} store locations` : "Store locations"} />
        </Fragment>
      ))}
    </>
  );
}
