import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Image as ImageIcon, Link2, TriangleAlert } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Alert, Button, Card, CardHeader, Input, Textarea, useToast } from "./ui";
import { api, ApiError } from "../lib/api";
import { LogoBgPicker } from "./LogoBgPicker";
import { cn } from "../lib/utils";

type Check = "empty" | "checking" | "ok" | "error";
const isHttps = (v: string) => { try { const u = new URL(v); return u.protocol === "https:" && !!u.hostname && !u.username && !u.password; } catch { return false; } };

/**
 * Name + logo-link editor shared by brand and sub-brand settings. The logo is a link the browser loads,
 * so it is test-loaded off-screen before saving. `preview` draws how the name and logo look in the app.
 */
export function IdentityForm({ title, label, endpoint, name: savedName, logoUrl: savedLogo, logoBg: savedBg, description: savedDesc, invalidate, nameHint, preview }: {
  /** Pass (even as null) to show an editable description. */
  description?: string | null;
  title: string; label: string; endpoint: string; name: string; logoUrl: string | null; logoBg: string | null; invalidate: string[][];
  nameHint: string; preview(p: { name: string; logo: string | null; bg: string | null }): ReactNode;
}) {
  const qc = useQueryClient(); const toast = useToast();
  const [name, setName] = useState(savedName);
  const [logo, setLogo] = useState(savedLogo ?? "");
  const [bg, setBg] = useState(savedBg ?? "");
  const [desc, setDesc] = useState(savedDesc ?? "");
  const [errs, setErrs] = useState<Record<string, string>>({});
  const url = logo.trim();
  const [check, setCheck] = useState<Check>(url ? "checking" : "empty");

  useEffect(() => {
    if (!url) { setCheck("empty"); return; }
    if (!isHttps(url)) { setCheck("error"); return; }
    setCheck("checking");
    let live = true;
    const img = new Image();
    img.referrerPolicy = "no-referrer";
    img.onload = () => live && setCheck("ok");
    img.onerror = () => live && setCheck("error");
    img.src = url;
    return () => { live = false; img.onload = img.onerror = null; };
  }, [url]);

  const hasDesc = savedDesc !== undefined;
  const dirty = name.trim() !== savedName || url !== (savedLogo ?? "") || bg !== (savedBg ?? "") || (hasDesc && desc.trim() !== (savedDesc ?? ""));
  const valid = name.trim().length > 0 && (check === "ok" || check === "empty");

  const save = useMutation({
    mutationFn: () => api.patch(endpoint, { name: name.trim(), logo_url: url || null, logo_bg: bg || null, ...(hasDesc ? { description: desc.trim() || null } : {}) }),
    onSuccess: () => { invalidate.forEach((k) => qc.invalidateQueries({ queryKey: k })); toast.success(`${label} updated`); setErrs({}); },
    onError: (e: ApiError) => setErrs(Object.keys(e.fields).length ? e.fields : { form: e.message }),
  });

  const logoError = errs.logo_url ?? (check === "error" ? (isHttps(url) ? "We couldn't load an image from this link. Check it opens in a browser." : "Enter a full https:// link to the logo image.") : undefined);

  return (
    <Card>
      <CardHeader title={title} description="Saved changes show for everyone straight away." />
      <form className="grid gap-8 p-card lg:grid-cols-[minmax(0,1fr)_20rem]" onSubmit={(e) => { e.preventDefault(); setErrs({}); if (valid && dirty) save.mutate(); }} noValidate>
        <div className="space-y-4">
          <Input label={`${label} name`} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} error={errs.name} hint={nameHint} />
          <Input label="Logo link" type="url" icon={Link2} inputMode="url" autoComplete="off" placeholder="https://example.com/logo.png" value={logo}
            onChange={(e) => setLogo(e.target.value)} error={logoError}
            hint="Paste a link to your logo image (PNG, SVG or WebP, ideally square or wide on a transparent or white background). Leave empty to use the default." />
          <LogoBgPicker value={bg} onChange={setBg} />
          {hasDesc && <Textarea label="Description" value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={2000} error={errs.description} hint="Optional. Visible to your team only." />}
          {errs.form && <Alert tone="error">{errs.form}</Alert>}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button type="submit" loading={save.isPending} disabled={!dirty || !valid}>Save changes</Button>
            {url && <Button type="button" variant="ghost" onClick={() => setLogo("")}>Remove logo</Button>}
            {dirty && <Button type="button" variant="ghost" onClick={() => { setName(savedName); setLogo(savedLogo ?? ""); setBg(savedBg ?? ""); setDesc(savedDesc ?? ""); setErrs({}); }}>Discard</Button>}
          </div>
        </div>

        <aside aria-label="Preview" className="space-y-3">
          <p className="text-sm font-medium">Preview</p>
          <div className="rounded-2xl border border-line bg-ground p-4">
            <div className="grid h-32 place-items-center rounded-xl bg-white ring-1 ring-line ring-inset" style={{ background: bg || undefined }}>
              {check === "ok" ? <img src={url} alt={`${name} logo`} referrerPolicy="no-referrer" className="max-h-24 max-w-[80%] object-contain" />
                : check === "checking" ? <span className="text-sm text-muted-foreground">Loading logo…</span>
                : <span className="grid place-items-center gap-2 text-muted-foreground"><ImageIcon className="size-8" aria-hidden /><span className="text-xs">{check === "error" ? "No image to show" : "Default in use"}</span></span>}
            </div>
            <p className={cn("mt-3 flex items-center gap-2 text-sm", check === "ok" ? "text-success" : check === "error" ? "text-danger" : "text-muted-foreground")} aria-live="polite">
              {check === "ok" ? <><CheckCircle2 className="size-4" aria-hidden />Logo loads correctly</> : check === "error" ? <><TriangleAlert className="size-4" aria-hidden />Can't use this link</> : check === "checking" ? "Checking the link…" : "No logo link set"}
            </p>
          </div>
          <div className="rounded-2xl border border-line bg-card p-4">
            <p className="mb-3 text-xs font-medium text-muted-foreground">How it appears</p>
            {preview({ name: name.trim() || savedName, logo: check === "ok" ? url : null, bg: bg || null })}
          </div>
        </aside>
      </form>
    </Card>
  );
}
