export type Role = "super_admin" | "admin" | "sub_brand_admin" | "manager";
/** Placement: brand_ids for admins, brand_id for sub brand admins, sub_brand_id for managers. */
export interface User {
  id: string; full_name: string; email: string; role: Role; is_active: boolean;
  brand_ids: string[]; brand_id: string | null; sub_brand_id: string | null;
  /** Managers only. */
  store: Store | null;
}
/** The name of one of a sub-brand's store locations. */
export type Store = string;
export interface PublicLocation { name: string; address: string | null }
export interface StoreLocation extends PublicLocation { id: string; is_active: boolean }
export interface Session { user: User; csrf_token: string }
export interface Ref { id: string; name: string }
export interface Person { id: string; full_name: string }
/** Public (anonymous) view of a sub-brand. */
export interface SubBrand { id: string; name: string; logo_url?: string | null; logo_bg?: string | null; brand: Ref; locations: PublicLocation[] }
/** Admin view, includes assignment and counts. */
export interface AdminSubBrand {
  id: string; name: string; description: string | null; logo_url: string | null; logo_bg: string | null; is_active: boolean;
  brand: Ref; brand_is_active: boolean; assignee: Person & { is_active: boolean }; locations: StoreLocation[];
  lead_count: number; usable: boolean;
}
export interface Brand { id: string; name: string; description: string | null; logo_url: string | null; logo_bg: string | null; is_active: boolean; admins: (Person & { is_active: boolean })[] }
export interface PlanLimits { sub_brands: number; stores: number; people_per_store: number }
export interface BrandPlan { limits: PlanLimits; sub_brands_used: number; stores: { name: string; people: number }[]; sales_email: string | null }
export interface Lead {
  id: string; full_name: string; email: string | null; phone: string; /** Further numbers for the same customer. */ extra_phones: string[]; reason: string; has_photo: boolean; brand: Ref; sub_brand: Ref;
  assigned_manager: Person; registered_by: Person | null; created_at: string;
  channel: Channel; store: Store | null; location: string | null; lead_source: string | null; customer_type: CustomerType | null;
  project_stage: string | null; product_category: string | null;
  /** null only on leads from before status tracking. */
  status: LeadStatus | null;
  assignment_method: "previous" | "load" | "manual" | "previous_unavailable" | null;
  /** Decimal strings. Per lead; never added up across sub-brands. */
  quotation_value: string | null; order_value: string | null; drawing_link: string | null;
  /** Customer requirements, preferred site visit dates, special instructions. */
  notes: string | null; event: Ref | null;
  /** The team member who most recently attended the customer. */
  attended_by: Person | null;
  /** Earlier visits by the same person (same phone or email) at the same sub-brand. */
  repeat_count?: number; last_visit_at?: string | null;
}
export type Channel = "walk_in" | "phone" | "import";
export interface Visit { id: string; attended_by: Person; recorded_by: Person; note: string | null; visited_at: string }
export interface EventSummary {
  id: string; name: string; venue: string | null; starts_on: string | null; ends_on: string | null; is_active: boolean;
  brand: Ref; sub_brand: Ref; lead_count: number; won_count: number; created_at: string;
}
export interface Bucket { key: string; name: string; count: number }
export interface EventDetail extends EventSummary {
  by_status: Bucket[]; by_source: Bucket[]; by_manager: Bucket[]; daily: { date: string; count: number }[];
  /** Decimal strings. One sub-brand, so these can be added up. */
  quotation_total: string; order_total: string;
}
export interface ImportResult {
  dry_run: boolean; total: number; created: number; skipped: number; failed: number;
  problems: { row: number; name: string; outcome: "created" | "skipped" | "error"; message: string | null }[];
}
export type CustomerType = "new" | "existing";
export type LeadStatus = "new" | "in_progress" | "won" | "lost";
/** What creating a check-in returns: no contact details, status or values. */
export interface CreatedLead {
  id: string; full_name: string; reason: string; has_photo: boolean; brand: Ref; sub_brand: Ref; store: Store | null; assigned_manager: Person;
  repeat_count: number;
  /** The same visit was submitted twice, so no new check-in was made. */
  already_checked_in: boolean;
  /** The signed-in user can open this lead. */
  can_open: boolean;
}
export interface AssignmentPreview {
  suggested: StorePerson | null; method: string; previous: StorePerson | null; previous_unavailable: boolean; existing_customer: boolean;
}
export interface StorePerson extends Person { store: Store | null }
export interface ManagerOption extends StorePerson { active_leads: number }
export interface LeadFile { id: string; filename: string; content_type: string; size: number; created_at: string }
export interface Page<T> { items: T[]; total: number; page: number; page_size: number }
export interface AssigneePreview { sub_brand: Ref; brand: Ref; assigned_manager: Person }
export interface CountBy { id: string; name: string; group: string | null; count: number }
export interface Dashboard {
  total_leads: number; leads_today: number; leads_this_week: number; leads_this_month: number;
  range_leads: number; date_from: string; date_to: string;
  total_brands: number; total_sub_brands: number; total_managers: number;
  by_brand: CountBy[]; by_sub_brand: CountBy[]; by_manager: CountBy[];
  daily: { date: string; count: number }[]; recent: Lead[];
}
export interface AuditLog {
  id: string; user_name: string | null; action: string; entity_type: string;
  entity_id: string | null; metadata: Record<string, unknown>; created_at: string;
  /** Plain-language fields filled in by the API. */
  label: string; tone: "neutral" | "info" | "success" | "danger"; description: string; entity_label: string; entity_name: string | null;
}

export type SearchKind = "check_in" | "sub_brand" | "brand" | "person";
export interface SearchHit { id: string; title: string; subtitle: string | null; meta: string | null; ref: string | null }
export interface SearchGroup { kind: SearchKind; label: string; total: number; hits: SearchHit[] }
export interface SearchResults { query: string; groups: SearchGroup[] }
