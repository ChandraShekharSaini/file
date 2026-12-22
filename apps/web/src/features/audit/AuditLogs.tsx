import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Badge, Card, EmptyState, Combobox, PageHeader, Pagination, Table, TableSkeleton, Td, Th } from "../../components/ui";
import { get } from "../../lib/api";
import { fmtDateTime } from "../../lib/utils";
import type { AuditLog, Page } from "../../types/api";

const ENTITIES = [{ value: "user", label: "Users and sign-ins" }, { value: "brand", label: "Brands" }, { value: "sub_brand", label: "Sub-brands" }, { value: "lead", label: "Check-ins" }];

export default function AuditLogs() {
  const [page, setPage] = useState(1);
  const [entity, setEntity] = useState("");
  const logs = useQuery({
    queryKey: ["audit", page, entity], placeholderData: (p) => p,
    queryFn: () => get<Page<AuditLog>>("/audit-logs", { page, page_size: 20, entity_type: entity || undefined }),
  });
  return (
    <>
      <PageHeader title="Audit logs" description="Who did what, and when. Visitor details and credentials are never recorded here." />
      <Card>
        <div className="border-b p-4">
          <Combobox ariaLabel="Filter by entity" value={entity} onChange={(v) => { setEntity(v); setPage(1); }} allLabel="All activity"
            options={ENTITIES} />
        </div>
        <Table label="Audit logs" min="56rem" busy={logs.isFetching && !logs.isLoading}>
          <thead><tr><Th>When</Th><Th>Who</Th><Th>What happened</Th><Th>Item</Th></tr></thead>
          {logs.isLoading ? <TableSkeleton cols={4} /> : (
            <tbody>
              {logs.data?.items.map((l) => (
                <tr key={l.id}>
                  <Td className="whitespace-nowrap"><time dateTime={l.created_at} className="block font-medium tabular-nums">{fmtDateTime(l.created_at)}</time></Td>
                  <Td>{l.user_name ?? <span className="text-muted-foreground">Visitor (public form)</span>}</Td>
                  <Td className="min-w-80 whitespace-normal"><div className="flex flex-wrap items-center gap-x-3 gap-y-1" title={`${l.action}${Object.keys(l.metadata).length ? ` ${JSON.stringify(l.metadata)}` : ""}`}>
                    <Badge tone={l.tone}><span className="whitespace-nowrap">{l.label}</span></Badge>
                    <span className="text-sm text-muted-foreground">{l.description}</span></div></Td>
                  <Td><p className="font-medium">{l.entity_name ?? l.entity_label}</p>
                    <p className="text-xs text-muted-foreground">{l.entity_name ? l.entity_label : l.entity_id ? `Ref ${l.entity_id.slice(0, 8).toUpperCase()}` : ""}</p></Td>
                </tr>
              ))}
            </tbody>
          )}
        </Table>
        {logs.data?.items.length === 0 && <EmptyState title="No activity yet" />}
        <Pagination page={page} pageSize={20} total={logs.data?.total ?? 0} onPage={setPage} />
      </Card>
    </>
  );
}
