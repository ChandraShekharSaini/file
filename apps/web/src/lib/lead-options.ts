import type { Channel, CustomerType, LeadStatus, ManagerOption, SubBrand } from "../types/api";

// Mirrors the choices in the API (leads/schemas.py)
export const LEAD_SOURCES = ["Referral", "Website", "Social media", "Advertisement", "Architect/Designer", "Other"];
export const PROJECT_STAGES = ["Planning", "Construction", "Renovation", "Ready to install"];
export const PRODUCT_CATEGORIES = ["Windows", "Doors", "Security doors", "Other"];
export const CUSTOMER_TYPE_LABEL: Record<CustomerType, string> = { new: "New customer", existing: "Existing customer" };
export const CHANNEL_LABEL: Record<Channel, string> = { walk_in: "Walk-in", phone: "Phone enquiry", import: "Imported" };
export const STATUS_LABEL: Record<LeadStatus, string> = { new: "New", in_progress: "In progress", won: "Won", lost: "Lost" };

/** The store names open at any of these sub-brands, once each. */
export const storeNames = (subBrands: Pick<SubBrand, "locations">[]) =>
  [...new Set(subBrands.flatMap((s) => (s.locations ?? []).filter((l) => !("is_active" in l) || l.is_active).map((l) => l.name)))].sort();

/** Manager choices grouped by store, with `first` (the store being visited) at the top. */
export function managerOptions(managers: ManagerOption[], first?: string | null) {
  const group = (m: ManagerOption) => (m.store ? `${m.store} store` : "No store set");
  return [...managers].sort((a, b) => Number(b.store === first) - Number(a.store === first) || group(a).localeCompare(group(b)))
    .map((m) => ({ value: m.id, label: `${m.full_name} · ${m.active_leads} active`, display: `${m.full_name} (${m.store ?? "no store"})`, group: group(m) }));
}

export const toOptions = (values: string[]) => values.map((v) => ({ value: v, label: v }));
export const labelOptions = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));
