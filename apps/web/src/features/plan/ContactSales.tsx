import { Mail } from "lucide-react";

/** The one way to ask for a bigger plan. Without a configured address it says so in words. */
export function ContactSales({ email, about }: { email?: string | null; about: string }) {
  if (!email) return <p className="text-sm text-muted-foreground">Please contact our sales team to upgrade.</p>;
  return (
    <a className="btn btn-secondary" href={`mailto:${email}?subject=${encodeURIComponent("Upgrade our plan")}&body=${encodeURIComponent(about)}`}>
      <Mail className="size-4" aria-hidden />Contact sales
    </a>
  );
}
