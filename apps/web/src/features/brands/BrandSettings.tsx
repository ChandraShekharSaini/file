import { useQuery } from "@tanstack/react-query";
import { Button, Card, EmptyState, PageHeader, Skeleton } from "../../components/ui";
import { IdentityForm } from "../../components/IdentityForm";
import { Logo } from "../../components/layout/Logo";
import { PlanCard } from "../plan/PlanCard";
import { get } from "../../lib/api";
import type { Brand } from "../../types/api";

/** Brand admins edit the name and logo of the brands they run, and see how full each plan is. */
export default function BrandSettings() {
  const brands = useQuery({ queryKey: ["brands"], queryFn: () => get<Brand[]>("/brands") });
  return (
    <>
      <PageHeader title="Brand settings" description="Change your brand's name and logo. Both appear in the sidebar and across the app for your whole team." />
      {brands.isLoading && <Card className="space-y-4 p-card"><Skeleton className="h-10 w-64" /><Skeleton className="h-24 w-full" /></Card>}
      {brands.isError && <Card><EmptyState title="Couldn't load your brand" text={(brands.error as Error).message} action={<Button onClick={() => brands.refetch()}>Retry</Button>} /></Card>}
      {brands.data?.length === 0 && <Card><EmptyState title="No brand assigned" text="Ask a super admin to assign you to a brand." /></Card>}
      {brands.data?.map((b) => (
        <IdentityForm key={`${b.id}:${b.name}:${b.logo_url}:${b.logo_bg}`} title={brands.data.length > 1 ? b.name : "Name and logo"} label="Brand" endpoint={`/brands/${b.id}`}
          name={b.name} logoUrl={b.logo_url} logoBg={b.logo_bg} invalidate={[["brands"]]} nameHint="Shown next to the logo in the sidebar."
          preview={({ name, logo, bg }) => <Logo brand={{ name, logo_url: logo, logo_bg: bg }} />} />
      ))}
      {brands.data?.map((b) => <PlanCard key={b.id} brand={b} />)}
    </>
  );
}
