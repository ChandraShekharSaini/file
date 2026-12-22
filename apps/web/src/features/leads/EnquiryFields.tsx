import { Controller, useFormContext } from "react-hook-form";
import { z } from "zod";
import { Combobox, Input, Segmented } from "../../components/ui";
import { CUSTOMER_TYPE_LABEL, LEAD_SOURCES, PRODUCT_CATEGORIES, PROJECT_STAGES, labelOptions, toOptions } from "../../lib/lead-options";

const link = z.string().trim().max(2048).refine((v) => !v || /^https:\/\/[^\s]+\.[^\s]+$/.test(v), "Use a link that starts with https://");

/** Used by both check-in forms and the edit panel. Empty string = not given. */
export const enquiryShape = {
  location: z.string().trim().max(200),
  lead_source: z.string(),
  customer_type: z.string(),
  project_stage: z.string(),
  product_category: z.string(),
  drawing_link: link,
};
/** A new check-in must say where the customer is from, how they heard of us and whether they are new. */
export const requiredEnquiryShape = {
  ...enquiryShape,
  location: z.string().trim().min(2, "Enter the customer's location or area").max(200),
  lead_source: z.string().min(1, "Select how they heard about us"),
  customer_type: z.string().min(1, "Select new or existing"),
};
export type Enquiry = z.infer<z.ZodObject<typeof enquiryShape>>;
export const emptyEnquiry: Enquiry = { location: "", lead_source: "", customer_type: "", project_stage: "", product_category: "", drawing_link: "" };

/** The questions every new check-in must answer. */
export function EnquiryBasics({ optional, visitor }: { optional?: boolean; visitor?: boolean }) {
  const { register, control, formState } = useFormContext<Enquiry>();
  const errors = formState.errors;
  // On the edit panel older leads may lack these, so nothing is forced there.
  const mark = optional ? " (optional)" : "";
  return (
    <>
      <Controller control={control} name="customer_type" render={({ field }) => (
        <Segmented label={`Customer type${mark}`} value={field.value} onChange={field.onChange} options={labelOptions(CUSTOMER_TYPE_LABEL)} error={errors.customer_type?.message} />
      )} />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Input label={`Location${mark}`} placeholder={visitor ? "Your area or city" : "Area or city"} autoComplete="address-level2" error={errors.location?.message} {...register("location")} />
        <Controller control={control} name="lead_source" render={({ field }) => (
          <Combobox label={`How did ${visitor ? "you" : "they"} hear about us?${mark}`} value={field.value} onChange={field.onChange} options={toOptions(LEAD_SOURCES)} error={errors.lead_source?.message} />
        )} />
      </div>
    </>
  );
}

/** Nice to have. */
export function ProjectExtras() {
  const { register, control, formState } = useFormContext<Enquiry>();
  return (
    <>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Controller control={control} name="project_stage" render={({ field }) => (
          <Combobox label="Project stage (optional)" value={field.value} onChange={field.onChange} allLabel="Not sure" options={toOptions(PROJECT_STAGES)} />
        )} />
        <Controller control={control} name="product_category" render={({ field }) => (
          <Combobox label="Product (optional)" value={field.value} onChange={field.onChange} allLabel="Not sure" options={toOptions(PRODUCT_CATEGORIES)} />
        )} />
      </div>
      <Input label="Drawing link (optional)" type="url" inputMode="url" placeholder="https://" hint="A shared Drive, Dropbox or similar link." error={formState.errors.drawing_link?.message} {...register("drawing_link")} />
    </>
  );
}

/** All enquiry fields together, for the edit panel. */
export function EnquiryFields({ optional }: { optional?: boolean }) {
  return <><EnquiryBasics optional={optional} /><ProjectExtras /></>;
}
