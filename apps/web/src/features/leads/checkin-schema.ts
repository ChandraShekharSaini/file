import { z } from "zod";
import { emptyEnquiry, requiredEnquiryShape } from "./EnquiryFields";
import { extraPhonesShape } from "./ExtraPhones";

/** Everything about the check-in form's data: add or change a field here, then show it in NewLead.tsx. */
export const schema = z.object({
  full_name: z.string().trim().min(2, "Enter the visitor's full name").max(200),
  email: z.string().trim().refine((v) => !v || z.email().safeParse(v).success, "Enter a valid email address"),
  phone: z.string().trim().min(7, "Enter a valid phone number").max(32),
  extra_phones: extraPhonesShape,
  notes: z.string().trim().max(2000, "Keep it under 2000 characters"),
  event_id: z.string(), // staff pick one; the public page takes it from the link
  attended_by_id: z.string(), // staff only
  store: z.string().min(1, "Select the store"),
  sub_brand_id: z.string().min(1, "Select a sub-brand"),
  reason: z.string().trim().min(3, "Tell us why you are visiting").max(500, "Keep it under 500 characters"),
  ...requiredEnquiryShape,
  channel: z.string(),
  assigned_user_id: z.string(), // staff only; "auto" lets the server decide
});
export type Form = z.infer<typeof schema>;

export const FIELD_LABEL: Record<keyof Form, string> = {
  store: "Store", sub_brand_id: "Who you're visiting", full_name: "Full name", phone: "Phone number", extra_phones: "Other phone numbers", notes: "Notes", event_id: "Event", attended_by_id: "Attended by", email: "Email address", reason: "Reason for visit",
  location: "Location", lead_source: "Lead source", customer_type: "Customer type", project_stage: "Project stage",
  product_category: "Product", drawing_link: "Drawing link", channel: "Type", assigned_user_id: "Assigned manager",
};

export const AUTO = "auto";
export const empty: Form = { full_name: "", email: "", phone: "", extra_phones: [], notes: "", event_id: "", attended_by_id: "", sub_brand_id: "", store: "", reason: "", ...emptyEnquiry, channel: "walk_in", assigned_user_id: AUTO };

/** Drops the optional fields that were left blank, and everything only staff may send. */
export function toBody({ channel, assigned_user_id, attended_by_id, ...v }: Form, staff: boolean) {
  const extra = v.extra_phones.map((p) => p.trim()).filter(Boolean);
  const body = Object.fromEntries(Object.entries({ ...v, extra_phones: extra }).filter(([, x]) => x !== "" && !(Array.isArray(x) && !x.length)));
  if (!staff) return body;
  return { ...body, channel, ...(attended_by_id ? { attended_by_id } : {}), ...(assigned_user_id === AUTO ? {} : { assigned_user_id }) };
}
