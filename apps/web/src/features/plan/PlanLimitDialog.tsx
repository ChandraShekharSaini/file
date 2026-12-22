import { useEffect, useState } from "react";
import { Button, Dialog } from "../../components/ui";
import { PLAN_LIMIT_EVENT, type PlanLimit } from "../../lib/api";
import { ContactSales } from "./ContactSales";

/** Mounted once. Whatever screen hit a plan limit, the same prompt appears. */
export function PlanLimitDialog() {
  const [hit, setHit] = useState<PlanLimit | null>(null);
  useEffect(() => {
    const show = (e: Event) => setHit((e as CustomEvent<PlanLimit>).detail);
    window.addEventListener(PLAN_LIMIT_EVENT, show);
    return () => window.removeEventListener(PLAN_LIMIT_EVENT, show);
  }, []);
  return (
    <Dialog open={!!hit} onClose={() => setHit(null)} title="You've reached your plan limit" description={hit?.message}>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Button variant="ghost" onClick={() => setHit(null)}>Close</Button>
        <ContactSales email={hit?.salesEmail} about={hit?.message ?? ""} />
      </div>
    </Dialog>
  );
}
