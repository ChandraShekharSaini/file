import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronDown, Mail, Phone, ShieldCheck, User, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import hotToast, { Toaster } from "react-hot-toast";
import { Controller, FormProvider, useForm, type FieldErrors } from "react-hook-form";
import { Alert, Button, Card, Combobox, Input, Segmented, Textarea } from "../../components/ui";
import { api, ApiError, get } from "../../lib/api";
import { cn } from "../../lib/utils";
import { CHANNEL_LABEL, labelOptions, managerOptions, storeNames, toOptions } from "../../lib/lead-options";
import type { AdminSubBrand, AssignmentPreview, CreatedLead, EventSummary, ManagerOption, SubBrand } from "../../types/api";
import { useAuth } from "../auth/AuthContext";
import { AUTO, FIELD_LABEL, empty, schema, toBody, type Form } from "./checkin-schema";
import { Done, type Created } from "./Confirmation";
import { EnquiryBasics, ProjectExtras } from "./EnquiryFields";
import { ExtraPhones } from "./ExtraPhones";
import { FileDrop, FileRow, MAX_FILES, uploadDrawing } from "./FileDrop";
import { SubBrandPicker } from "./SubBrandPicker";

const TOAST_ID = "checkin-error"; // one toast at a time: a new error replaces the old one instead of stacking

/** Toast for a form that can't be submitted yet. The inline messages under each field stay; the toast says what's wrong at a glance. */
function toastInvalid(errs: FieldErrors<Form>) {
  const keys = (Object.keys(errs) as (keyof Form)[]).filter((k) => errs[k]);
  if (!keys.length) return;
  hotToast.error(
    <div className="space-y-1">
      <p className="font-semibold">{keys.length === 1 ? "One detail needs attention" : `${keys.length} details need attention`}</p>
      {keys.length > 3
        ? <p className="text-sm font-normal">Each one is marked on the form.</p>
        : <ul className="list-disc pl-4 text-sm font-normal">{keys.map((k) => <li key={k}>{FIELD_LABEL[k]}: {String(errs[k]?.message ?? "check this field")}</li>)}</ul>}
    </div>,
    { id: TOAST_ID, duration: 6000 },
  );
}

/** Brings the first problem on the page into view, whatever kind of control it is. */
function showFirstError() {
  setTimeout(() => {
    const bad = document.querySelector<HTMLElement>('form [aria-invalid="true"]');
    const target = bad?.matches('[role="radiogroup"]') ? bad.querySelector<HTMLElement>("button") : bad;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ behavior: "smooth", block: "center" });
  });
}
/** One form for both entrances: the public reception page, and (with `staff`) the signed-in registration page. */
export default function NewLead({ staff = false }: { staff?: boolean }) {
  const { user } = useAuth();
  const [created, setCreated] = useState<Created | null>(null);
  const [formError, setFormError] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [otherReason, setOtherReason] = useState(false);
  // One key per submission attempt: retries/double-clicks reuse it, a new lead gets a fresh one.
  const idemKey = useRef(crypto.randomUUID());
  // A tablet can be bookmarked with ?store=Hyderabad; staff default to the store they sit in.
  const [params] = useSearchParams();
  const wanted = params.get("store")?.toLowerCase();
  const store0 = (staff && !wanted ? user?.store : null) ?? "";
  // A stand or campaign can print a QR code that opens the page as ?event=<id>.
  const blank = { ...empty, store: store0, event_id: staff ? "" : params.get("event") ?? "" };

  const form = useForm<Form>({ resolver: zodResolver(schema), defaultValues: blank, shouldFocusError: false });
  const { register, handleSubmit, control, watch, reset, setError, setValue, getValues, formState: { errors } } = form;

  // Staff pick from their own sub-brands; the public page lists every sub-brand taking check-ins.
  const subBrands = useQuery({
    queryKey: staff ? ["sub-brands", "staff-form"] : ["public-sub-brands"],
    queryFn: async () => staff ? (await get<AdminSubBrand[]>("/sub-brands")).filter((s) => s.usable) : get<SubBrand[]>("/public/sub-brands"),
  });
  const subBrandId = watch("sub_brand_id");
  const reason = watch("reason");
  const channel = watch("channel");
  const phone = watch("phone");
  const email = watch("email");
  const store = watch("store");

  // The stores on offer are the chosen sub-brand's. Pick it for them when there is only one, or the link names it.
  const picked = subBrands.data?.find((o) => o.id === subBrandId);
  const storeList = storeNames(picked ? [picked] : []);
  const storeKey = storeList.join("\n");
  useEffect(() => {
    const names = storeKey ? storeKey.split("\n") : [];
    if (!names.length || names.includes(getValues("store"))) return;
    const match = names.find((s) => s.toLowerCase() === wanted) ?? (staff ? names.find((s) => s === user?.store) : undefined);
    setValue("store", match ?? (names.length === 1 ? names[0] : ""));
  }, [subBrandId, storeKey, wanted, staff, user?.store, getValues, setValue]);

  // A manager only has one sub-brand: pick it for them.
  const only = staff && subBrands.data?.length === 1 ? subBrands.data[0].id : "";
  useEffect(() => { if (only && !subBrandId) setValue("sub_brand_id", only); }, [only, subBrandId, setValue]);
  useEffect(() => { setValue("assigned_user_id", AUTO); }, [subBrandId, setValue]);

  const managers = useQuery({
    queryKey: ["managers", subBrandId], enabled: staff && !!subBrandId,
    queryFn: () => get<ManagerOption[]>(`/sub-brands/${subBrandId}/managers`),
  });
  const events = useQuery({
    queryKey: ["events", "open", subBrandId], enabled: staff && !!subBrandId,
    queryFn: () => get<EventSummary[]>("/events", { sub_brand_id: subBrandId, is_active: true }),
  });
  // Both belong to one sub-brand, so choosing another one clears them.
  const eventDefault = blank.event_id;
  useEffect(() => { setValue("event_id", eventDefault); setValue("attended_by_id", ""); }, [subBrandId, eventDefault, setValue]);
  // Wait for typing to stop before asking who this customer dealt with before.
  const [lookup, setLookup] = useState({ phone: "", email: "" });
  useEffect(() => { const t = setTimeout(() => setLookup({ phone, email }), 500); return () => clearTimeout(t); }, [phone, email]);
  const preview = useQuery({
    queryKey: ["assignment-preview", subBrandId, store, lookup.phone, lookup.email], retry: false,
    enabled: staff && !!subBrandId && lookup.phone.replace(/\D/g, "").length >= 10,
    queryFn: async () => (await api.post<{ data: AssignmentPreview }>("/leads/assignment-preview", { sub_brand_id: subBrandId, ...(store && { store }), ...lookup })).data.data,
  });
  const returning = preview.data?.existing_customer;
  useEffect(() => { if (returning && !getValues("customer_type")) setValue("customer_type", "existing"); }, [returning, getValues, setValue]);
  const mustChoose = !!preview.data?.previous_unavailable;

  const submit = useMutation({
    mutationFn: async (values: Form): Promise<Created> => {
      const lead = (await api.post<{ data: CreatedLead }>(staff ? "/leads/staff" : "/leads", toBody(values, staff), { headers: { "Idempotency-Key": idemKey.current } })).data.data;
      // The check-in is saved at this point, so a failed upload is reported, not thrown.
      const failed: string[] = [];
      for (const f of files) await uploadDrawing(lead.id, f).catch(() => failed.push(f.name));
      return { lead, values, failed };
    },
    onSuccess: setCreated,
    onError: (e: ApiError) => {
      setFormError("");
      const fieldErrs = Object.entries(e.fields ?? {});
      if (fieldErrs.length) {
        fieldErrs.forEach(([f, m]) => setError(f as keyof Form, { message: m }));
        hotToast.error("Please fix the highlighted fields and try again.", { id: TOAST_ID });
      } else { setFormError(e.message); hotToast.error(e.message, { id: TOAST_ID }); }
    },
  });

  const send = (v: Form) => {
    if (submit.isPending) return;
    if (staff && mustChoose && v.assigned_user_id === AUTO) {
      setError("assigned_user_id", { message: "Choose a manager" });
      toastInvalid({ assigned_user_id: { type: "required", message: "Choose a manager" } });
      return;
    }
    submit.mutate(v);
  };

  const invalid = (errs: FieldErrors<Form>) => { toastInvalid(errs); showFirstError(); };

  const another = () => {
    idemKey.current = crypto.randomUUID();
    reset(blank); setCreated(null); setFormError(""); setFiles([]); setExtrasOpen(false); setOtherReason(false);
    setTimeout(() => window.scrollTo({ top: 0 }), 0);
  };

  if (created) return <Done {...created} staff={staff} onNext={another} />;

  const options = subBrands.data ?? [];
  const chosen = options.find((o) => o.id === subBrandId);
  const phoneEnquiry = channel === "phone";

  // The purpose dropdown fills `reason`; "Other" (and phone enquiries, which need notes) get a text box.
  const purpose = REASONS.includes(reason) ? reason : otherReason || reason ? OTHER : "";
  const pickPurpose = (v: string) => {
    setOtherReason(v === OTHER);
    setValue("reason", v === OTHER ? "" : v, { shouldValidate: v !== OTHER });
  };
  const showExtras = extrasOpen || !!errors.drawing_link;

  const nameField = <Input icon={User} label="Full name" placeholder="e.g. Rahul Patel" autoComplete="name" error={errors.full_name?.message} {...register("full_name")} />;
  const phoneField = <Input icon={Phone} label="Phone number" type="tel" inputMode="tel" placeholder="+91 98765 43210" autoComplete="tel" error={errors.phone?.message} {...register("phone")} />;
  const emailField = <Input icon={Mail} label="Email address (optional)" type="email" inputMode="email" placeholder="name@example.com" autoComplete="email" error={errors.email?.message} {...register("email")} />;
  const previous = preview.data?.previous;
  const customer = (
    <Group title={staff ? "Customer" : "Your details"}>
      {staff
        ? <><div className="grid items-start gap-4 sm:grid-cols-2">{phoneField}{nameField}</div><ExtraPhones />{emailField}</>
        : <>{nameField}<div className="grid items-start gap-4 sm:grid-cols-2">{phoneField}{emailField}</div><ExtraPhones /></>}
      {staff && previous && !mustChoose && <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite"><UserRound className="size-4 shrink-0 text-brand" aria-hidden />Returning customer, previously with {previous.full_name}{previous.store ? ` (${previous.store} store)` : ""}.</p>}
    </Group>
  );

  const visit = (
    <Group title={phoneEnquiry ? "Enquiry" : staff ? "Visit" : "Your visit"}>
      <Controller control={control} name="sub_brand_id" render={({ field }) => (
        <SubBrandPicker options={options} value={field.value} onChange={field.onChange} error={errors.sub_brand_id?.message} loading={subBrands.isLoading} failed={subBrands.isError} />
      )} />
      {chosen && !staff && <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite"><UserRound className="size-4 shrink-0 text-brand" aria-hidden />A manager from {chosen.name} will meet you.</p>}
      <Controller control={control} name="store" render={({ field }) => {
        const label = staff ? "Store" : "Which store are you at?";
        // A couple of stores sit side by side; a longer list becomes a dropdown.
        return storeList.length > 3
          ? <Combobox label={label} placeholder="Choose a store" value={field.value} onChange={field.onChange} options={toOptions(storeList)} error={errors.store?.message} />
          : storeList.length
            ? <Segmented label={label} value={field.value} onChange={field.onChange} options={toOptions(storeList)} error={errors.store?.message} />
            : <Combobox label={label} placeholder="Choose a sub-brand first" value="" onChange={field.onChange} options={[]} disabled error={errors.store?.message} />;
      }} />
      {staff && !!events.data?.length && (
        <Controller control={control} name="event_id" render={({ field }) => (
          <Combobox label="Event (optional)" hint="Pick the exhibition or campaign this lead came from." value={field.value} onChange={field.onChange} allLabel="Not from an event"
            options={events.data.map((e) => ({ value: e.id, label: e.name }))} />
        )} />
      )}
      {!phoneEnquiry && <Combobox label={staff ? "Why are they visiting?" : "Why are you visiting?"} placeholder="Choose a reason" value={purpose} onChange={pickPurpose}
        options={toOptions([...REASONS, OTHER])} error={purpose === OTHER ? undefined : errors.reason?.message} />}
      {(phoneEnquiry || purpose === OTHER) && <Textarea label={phoneEnquiry ? "Enquiry notes" : "Reason for visit"} placeholder={phoneEnquiry ? "What did they ask about?" : "Tell us in a few words"} maxLength={500} rows={2}
        error={errors.reason?.message} {...register("reason")} />}
    </Group>
  );

  const project = (
    <Group title={staff ? "Project" : "About your project"}>
      <EnquiryBasics visitor={!staff} />
      <Textarea label={staff ? "Requirements and notes (optional)" : "Anything we should know? (optional)"} maxLength={2000} rows={3}
        placeholder={staff ? "Customer requirements, preferred site visit date, special instructions" : "What you need, and when you would like a site visit"}
        error={errors.notes?.message} {...register("notes")} />
      <div>
        <button type="button" aria-expanded={showExtras} aria-controls="project-extras" onClick={() => setExtrasOpen((o) => !o)}
          className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm font-semibold">
          <span>Add project details <span className="font-normal text-muted-foreground">(optional)</span></span>
          <ChevronDown className={cn("size-4 shrink-0 transition-transform", showExtras && "rotate-180")} aria-hidden />
        </button>
        <div id="project-extras" hidden={!showExtras} className="space-y-4 pt-3">
          <ProjectExtras />
          {staff && (
            <>
              {files.length > 0 && <ul className="space-y-2">{files.map((f, i) => <FileRow key={`${f.name}-${i}`} name={f.name} size={f.size} onRemove={() => setFiles((x) => x.filter((_, j) => j !== i))} />)}</ul>}
              <FileDrop room={MAX_FILES - files.length} onFiles={(f) => setFiles((x) => [...x, ...f])} />
            </>
          )}
        </div>
      </div>
    </Group>
  );

  return (
    <div className="mx-auto w-full max-w-xl space-y-5">
      <Toaster position="top-center" gutter={12} containerStyle={{ top: 80 }}
        toastOptions={{
          style: { background: "var(--card)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: 16, padding: "12px 16px", fontSize: 14, maxWidth: 420, boxShadow: "0 10px 30px -10px rgb(0 0 0 / 0.25)" },
          error: { iconTheme: { primary: "var(--danger)", secondary: "#fff" }, ariaProps: { role: "alert", "aria-live": "assertive" } },
        }} />
      <header className="space-y-2 text-center">
        <h1 className="text-balance">{staff ? "Register a customer" : "Welcome. Let's check you in."}</h1>
        <p className="text-muted-foreground">{staff ? "The manager is notified when you save." : "Your host is notified the moment you finish."}</p>
        {!staff && user && <p><Link to={`/check-ins/new${store0 ? `?store=${encodeURIComponent(store0)}` : wanted ? `?store=${encodeURIComponent(wanted)}` : ""}`} className="btn btn-secondary btn-sm">Signed in? Register as staff and choose the manager</Link></p>}
      </header>

      <Card className="p-5 sm:p-7">
        <FormProvider {...form}>
          <form onSubmit={handleSubmit(send, invalid)} noValidate className="space-y-6">
            {staff && (
              <Controller control={control} name="channel" render={({ field }) => (
                <Segmented label="Type" value={field.value} onChange={field.onChange} options={labelOptions(CHANNEL_LABEL)} />
              )} />
            )}
            {visit}
            {customer}
            {project}

            {staff && subBrandId && (
              <Group title="Assigned manager">
                {previous && mustChoose && <Alert tone="error">{previous.full_name} dealt with this customer before but is unavailable. Choose another manager.</Alert>}
                <Controller control={control} name="assigned_user_id" render={({ field }) => (
                  <Combobox label="Manager" hint="Keep automatic, or choose anyone in this sub-brand." value={field.value} onChange={field.onChange} error={errors.assigned_user_id?.message}
                    placeholder="Choose a manager" loading={managers.isLoading}
                    options={[
                      ...(mustChoose ? [] : [{ value: AUTO, label: preview.data?.suggested ? `Automatic: ${preview.data.suggested.full_name}` : "Automatic (fewest active leads)" }]),
                      ...managerOptions(managers.data ?? [], store),
                    ]} />
                )} />
                <Controller control={control} name="attended_by_id" render={({ field }) => (
                  <Combobox label="Attended by (optional)" hint="The team member dealing with the customer right now." value={field.value} onChange={field.onChange}
                    allLabel="Not recorded yet" loading={managers.isLoading}
                    options={(managers.data ?? []).map((m) => ({ value: m.id, label: m.full_name, group: m.store ? `${m.store} store` : "No store set" }))} />
                )} />
              </Group>
            )}

            {formError && <Alert tone="error">{formError}</Alert>}
            <div className={cn("sticky bottom-0 -mb-3 space-y-2 bg-card/95 py-3 backdrop-blur", staff && "max-lg:bottom-24")}>
              <Button type="submit" size="lg" loading={submit.isPending} className="w-full">{staff ? "Save check-in" : "Check in"}</Button>
              <p className="text-center text-xs text-muted-foreground"><ShieldCheck className="mr-1 inline size-3.5 align-text-bottom" aria-hidden />{staff ? "Saved under your name." : "Your details are only shared with the team you're visiting."}</p>
            </div>
          </form>
        </FormProvider>
      </Card>
    </div>
  );
}

const OTHER = "Other";
const REASONS = ["Meeting", "Interview", "Delivery", "Enquiry"];

const Group = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section aria-label={title} className="space-y-4">
    <h2 className="border-b border-line pb-2">{title}</h2>
    {children}
  </section>
);
