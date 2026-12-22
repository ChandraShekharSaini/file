import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, KeyRound, LogOut, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { PwaSettings } from "../components/PwaSettings";
import { Badge, Button, Card, CardHeader, Input, PageHeader, StatusBadge, useToast, Alert, Loader } from "../components/ui";
import { useAuth } from "../features/auth/AuthContext";
import { api, ApiError, get } from "../lib/api";
import { ROLE_LABEL } from "../lib/roles";
import { initials } from "../lib/utils";
import type { AdminSubBrand, Role, User } from "../types/api";

const ACCESS: Record<Role, string[]> = {
  super_admin: ["Create brands and assign their admins", "Manage every user, brand and sub-brand", "View, search and export all check-ins", "View the full audit log"],
  admin: ["Manage the brands you are assigned to", "Create sub-brands and assign their owners", "Add sub brand admins and managers", "View, search and export your brands' check-ins", "View your brands' audit log"],
  sub_brand_admin: ["Manage the sub-brands you own", "Add managers for your sub-brands", "Register, edit and reassign their check-ins", "Search and export them"],
  manager: ["Register walk-ins and phone enquiries", "Update and hand over the check-ins assigned to you", "Export your check-ins to CSV"],
};

export default function Profile() {
  const { user, setUser, logout } = useAuth();
  if (!user) return null;
  return (
    <>
      <PageHeader title="Profile" description="Your account details and security." />
      <div className="grid max-w-5xl gap-6 lg:grid-cols-[2fr_3fr]">
        <div className="space-y-6">
          <Card className="p-6 text-center">
            <span className="mx-auto grid size-20 place-items-center rounded-full bg-tint font-display text-2xl font-extrabold text-deep">{initials(user.full_name)}</span>
            <h2 className="mt-4 text-lg font-semibold">{user.full_name}</h2>
            <p className="text-sm text-muted-foreground">{user.email}</p>
            <div className="mt-3 flex justify-center gap-2"><Badge tone="info">{ROLE_LABEL[user.role]}</Badge><StatusBadge active={user.is_active} /></div>
          </Card>
          <Card>
            <CardHeader title="What you can do" />
            <ul className="space-y-3 p-5 text-sm">
              {ACCESS[user.role].map((a) => <li key={a} className="flex gap-3"><Check className="mt-1 size-4 shrink-0 text-primary" aria-hidden />{a}</li>)}
            </ul>
          </Card>
          {(user.role === "sub_brand_admin" || user.role === "manager") && <MySubBrands role={user.role} />}
        </div>

        <div className="space-y-6">
          <NameForm user={user} onSaved={setUser} />
          <PasswordForm />
          <PwaSettings />
          <Card className="flex items-center justify-between gap-4 p-5">
            <div><p className="font-medium">Sign out</p><p className="text-sm text-muted-foreground">End your session on this device.</p></div>
            <Button variant="outline" onClick={logout}><LogOut className="size-4" />Sign out</Button>
          </Card>
        </div>
      </div>
    </>
  );
}

function NameForm({ user, onSaved }: { user: User; onSaved(u: User): void }) {
  const toast = useToast();
  const [name, setName] = useState(user.full_name);
  const [err, setErr] = useState("");
  const save = useMutation({
    mutationFn: async () => (await api.patch<{ data: User }>("/auth/me", { full_name: name })).data.data,
    onSuccess: (u) => { onSaved(u); setName(u.full_name); setErr(""); toast.success("Profile updated"); },
    onError: (e: ApiError) => setErr(e.fields.full_name ?? e.message),
  });
  const dirty = name.trim() !== user.full_name;
  return (
    <Card>
      <CardHeader title="Personal details" />
      <form className="space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Input label="Full name" value={name} onChange={(e) => setName(e.target.value)} error={err} required />
        <Input label="Email" value={user.email} readOnly disabled hint="Ask someone above you in the hierarchy to change your email or role." />
        <div className="flex justify-end"><Button type="submit" loading={save.isPending} disabled={!dirty}>Save changes</Button></div>
      </form>
    </Card>
  );
}

function PasswordForm() {
  const toast = useToast();
  const [f, setF] = useState({ current: "", next: "", confirm: "" });
  const [err, setErr] = useState<{ current?: string; next?: string; confirm?: string; form?: string }>({});
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const change = useMutation({
    mutationFn: () => api.post("/auth/change-password", { current_password: f.current, new_password: f.next }),
    onSuccess: () => { setF({ current: "", next: "", confirm: "" }); setErr({}); toast.success("Password changed. Other devices were signed out."); },
    onError: (e: ApiError) => {
      if (e.fields.new_password) setErr({ next: e.fields.new_password });
      else if (/current password/i.test(e.message)) setErr({ current: e.message });
      else setErr({ form: e.message });
    },
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (f.next !== f.confirm) return setErr({ confirm: "Passwords don't match" });
    setErr({}); change.mutate();
  };
  return (
    <Card>
      <CardHeader title="Password" description="Changing it signs you out everywhere else." action={<KeyRound className="size-5 text-muted-foreground" aria-hidden />} />
      <form className="space-y-4 p-5" onSubmit={submit}>
        <Input label="Current password" type="password" autoComplete="current-password" value={f.current} onChange={set("current")} error={err.current} required />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="New password" type="password" autoComplete="new-password" value={f.next} onChange={set("next")} error={err.next} hint="At least 10 characters." minLength={10} required />
          <Input label="Confirm new password" type="password" autoComplete="new-password" value={f.confirm} onChange={set("confirm")} error={err.confirm} required />
        </div>
        {err.form && <Alert tone="error">{err.form}</Alert>}
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-3.5" aria-hidden />Stored as a salted Argon2id hash.</p>
          <Button type="submit" loading={change.isPending} disabled={!f.current || !f.next || !f.confirm}>Update password</Button>
        </div>
      </form>
    </Card>
  );
}

function MySubBrands({ role }: { role: Role }) {
  // The API already limits this list to the caller's own sub-brands.
  const subs = useQuery({ queryKey: ["sub-brands", "mine"], queryFn: () => get<AdminSubBrand[]>("/sub-brands") });
  const mine = subs.data ?? [];
  return (
    <Card>
      <CardHeader title={role === "sub_brand_admin" ? "Your sub-brands" : "Your sub-brand"} description={role === "sub_brand_admin" ? "The sub-brands you own." : "New check-ins here are shared by who has the fewest active leads."} />
      <div className="flex flex-wrap gap-2 p-5">
        {mine.length ? mine.map((s) => <Badge key={s.id} tone="success">{s.name} · {s.brand.name}</Badge>)
          : <p className="text-sm text-muted-foreground">{subs.isLoading ? <span className="inline-flex items-center gap-2"><Loader label="Loading your sub-brands" />Loading…</span> : "None assigned yet. Ask your sub brand admin or admin."}</p>}
      </div>
    </Card>
  );
}
