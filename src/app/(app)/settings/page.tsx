"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { enablePush, pushState, type PushState } from "@/lib/push-client";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Download, Monitor, Moon, Sun, Smartphone } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Alert, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Segmented, Select } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import { fetchTransactions, errorMessage } from "@/lib/data";
import { removeAllReceipts } from "@/lib/receipts";
import { passwordSchema, firstError } from "@/lib/validation";
import { CURRENCIES, DATE_FORMATS, FREQUENCY_LABELS, type UserSettings } from "@/lib/types";
import { downloadCSV, downloadXLSX } from "@/lib/export";
import { transactionRows, TX_HEADERS } from "@/lib/rows";
import { formatDate } from "@/lib/format";

export default function SettingsPage() {
  const supabase = createClient();
  const router = useRouter();
  const { setTheme } = useTheme();
  const { userId, email, profile, settings, setSettings, refreshProfile, categories, notifyChange } = useApp();
  const toast = useToast();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [pwError, setPwError] = useState("");
  const [savingPw, setSavingPw] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipeText, setWipeText] = useState("");
  const [wipeError, setWipeError] = useState("");
  const [wiping, setWiping] = useState(false);
  const [payday, setPayday] = useState(settings.payday_day ? String(settings.payday_day) : "");
  const [usualPay, setUsualPay] = useState(settings.monthly_income != null ? String(Number(settings.monthly_income)) : "");
  const [push, setPush] = useState<PushState>("unsupported");
  useEffect(() => { pushState().then(setPush).catch(() => {}); }, []);

  async function savePayday() {
    const d = payday.trim() === "" ? null : /^\d{1,2}$/.test(payday.trim()) && Number(payday) >= 1 && Number(payday) <= 31 ? Number(payday) : undefined;
    const m = usualPay.trim() === "" ? null : /^\d{1,12}(\.\d{1,2})?$/.test(usualPay.replace(/,/g, "").trim()) ? Number(usualPay.replace(/,/g, "")) : undefined;
    if (d === undefined) return toast("Payday must be a day of the month, 1 to 31", "error");
    if (m === undefined) return toast("Monthly pay must be a number", "error");
    if (d === (settings.payday_day ?? null) && m === (settings.monthly_income != null ? Number(settings.monthly_income) : null)) return;
    await updateSetting({ payday_day: d, monthly_income: m });
  }

  async function toggleCheckin(on: boolean) {
    if (on && push !== "on") {
      const err = await enablePush(userId);
      if (err) return toast(err, "error");
      setPush("on");
    }
    await updateSetting({ morning_checkin: on });
  }

  async function wipeData() {
    setWipeError("");
    if (wipeText !== "DELETE") return setWipeError("Type DELETE in capitals to confirm.");
    setWiping(true);
    try {
      await removeAllReceipts(supabase, userId);
    } catch (e) {
      setWiping(false);
      return setWipeError(`Couldn't remove your receipt photos: ${errorMessage(e)}`);
    }
    const { error } = await supabase.rpc("delete_my_data", { confirm: "DELETE" });
    setWiping(false);
    if (error) return setWipeError(errorMessage(error));
    setWipeOpen(false);
    setSettings({ ...settings, onboarded_at: null, cash_savings: null, monthly_income: null, payday_day: null });
    toast("All your data was deleted. Your account is still here.");
    notifyChange();
    router.push("/dashboard");
  }


  const [sendingPreview, setSendingPreview] = useState(false);
  async function sendPreview() {
    setSendingPreview(true);
    try {
      const res = await fetch("/api/summary/preview", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Couldn't send the email.");
      toast(`Summary sent to ${body.to}`);
    } catch (e) {
      toast(errorMessage(e), "error");
    }
    setSendingPreview(false);
  }

  async function updateSetting(patch: Partial<UserSettings>) {
    const next = { ...settings, ...patch };
    setSettings(next);
    if (patch.theme) setTheme(patch.theme);
    const { error } = await supabase.from("user_settings").update(patch).eq("user_id", userId);
    if (error) {
      toast(errorMessage(error), "error");
      setSettings(settings);
    } else {
      toast("Saved");
      notifyChange();
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length > 80) return toast("Name is too long", "error");
    setSavingProfile(true);
    const { error } = await supabase.from("profiles").update({ display_name: name.trim() || null }).eq("id", userId);
    setSavingProfile(false);
    if (error) return toast(errorMessage(error), "error");
    await refreshProfile();
    toast("Profile updated");
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwError("");
    const p = passwordSchema.safeParse(pw);
    if (!p.success) return setPwError(firstError(p.error));
    if (pw !== pw2) return setPwError("Passwords don't match");
    setSavingPw(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setSavingPw(false);
    if (error) return setPwError(error.message);
    setPw("");
    setPw2("");
    toast("Password updated");
  }

  async function exportAll(fmt: "xlsx" | "csv") {
    setExporting(true);
    try {
      const [tx, budgets, goals, recurring] = await Promise.all([
        fetchTransactions(supabase),
        supabase.from("budgets").select("*").then((r) => r.data ?? []),
        supabase.from("savings_goals").select("*").then((r) => r.data ?? []),
        supabase.from("recurring_transactions").select("*").then((r) => r.data ?? []),
      ]);
      const stamp = new Date().toISOString().slice(0, 10);
      const txRows = transactionRows(tx, categories, settings.currency);
      if (fmt === "csv") {
        downloadCSV(`my-expenses-transactions-${stamp}.csv`, txRows, TX_HEADERS);
      } else {
        const cat = new Map(categories.map((c) => [c.id, c.name]));
        await downloadXLSX(`my-expenses-export-${stamp}.xlsx`, [
          { name: "Transactions", rows: txRows, headers: TX_HEADERS, moneyColumns: ["Amount"] },
          { name: "Categories", rows: categories.map((c) => ({ Name: c.name, "Used for": c.kind, Color: c.color, Created: c.created_at })) },
          { name: "Budgets", rows: budgets.map((b) => ({ "Budget for": b.category_id ? cat.get(b.category_id) ?? "" : "Overall", "Monthly amount": Number(b.amount) })), moneyColumns: ["Monthly amount"] },
          { name: "Savings goals", rows: goals.map((g) => ({ Name: g.name, Target: Number(g.target_amount), Saved: Number(g.current_amount), "Target date": g.target_date, Description: g.description })), moneyColumns: ["Target", "Saved"] },
          { name: "Recurring", rows: recurring.map((r) => ({ Description: r.description, Type: r.type, Amount: Number(r.amount), Frequency: FREQUENCY_LABELS[r.frequency as keyof typeof FREQUENCY_LABELS], Category: r.category_id ? cat.get(r.category_id) ?? "" : "", "Next due": r.next_due_date, "End date": r.end_date, Active: r.is_active ? "Yes" : "No" })), moneyColumns: ["Amount"] },
        ]);
      }
      toast("Export downloaded");
    } catch (e) {
      toast(errorMessage(e), "error");
    }
    setExporting(false);
  }

  async function deleteAccount() {
    setDeleteError("");
    if (confirmEmail.trim().toLowerCase() !== email.toLowerCase()) return setDeleteError("Type your email exactly to confirm.");
    setDeleting(true);
    try {
      await removeAllReceipts(supabase, userId);
    } catch (e) {
      setDeleting(false);
      return setDeleteError(`Couldn't remove your receipt photos: ${errorMessage(e)}`);
    }
    const { error } = await supabase.rpc("delete_my_account", { confirm_email: confirmEmail.trim() });
    if (error) {
      setDeleting(false);
      return setDeleteError(errorMessage(error));
    }
    await supabase.auth.signOut();
    router.replace("/login?notice=" + encodeURIComponent("Your account and all of its data were permanently deleted."));
  }

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Profile" />
          <form onSubmit={saveProfile} className="space-y-4 p-5">
            <Field label="Email"><Input value={email} disabled /></Field>
            <Field label="Display name"><Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
            <Button type="submit" loading={savingProfile}>Save profile</Button>
          </form>
        </Card>

        <Card>
          <CardHeader title="Preferences" />
          <div className="space-y-4 p-5">
            <Field label="Currency" hint="Changes how amounts are displayed. Stored amounts are not converted.">
              <Select value={settings.currency} onChange={(e) => updateSetting({ currency: e.target.value })}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="Date format">
              <Select value={settings.date_format} onChange={(e) => updateSetting({ date_format: e.target.value })}>
                {DATE_FORMATS.map((f) => <option key={f} value={f}>{formatDate("2026-03-14", f)}  ({f})</option>)}
              </Select>
            </Field>
            <Field label="Appearance">
              <Segmented
                value={settings.theme}
                onChange={(v) => updateSetting({ theme: v })}
                options={[
                  { value: "light", label: "Light" },
                  { value: "dark", label: "Dark" },
                  { value: "system", label: "System" },
                ]}
              />
            </Field>
            <div className="flex gap-3 text-muted" aria-hidden><Sun className="size-4" /><Moon className="size-4" /><Monitor className="size-4" /></div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Payday & daily check-in" subtitle="Safe to spend is counted to your next payday." />
          <div className="space-y-4 p-5">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Payday (day of month)"><Input inputMode="numeric" value={payday} onChange={(e) => setPayday(e.target.value)} onBlur={savePayday} placeholder="e.g. 1" /></Field>
              <Field label="Usual monthly pay" hint="Used until you've added a month of income."><Input inputMode="decimal" value={usualPay} onChange={(e) => setUsualPay(e.target.value)} onBlur={savePayday} placeholder="optional" /></Field>
            </div>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--accent)]" checked={!!settings.morning_checkin} disabled={push === "unsupported" || push === "denied" || push === "needs-install"} onChange={(e) => toggleCheckin(e.target.checked)} />
              <span>Morning check-in around 8 AM: &quot;{settings.currency === "INR" ? "₹420" : "$42"} safe to spend today. Rent due Friday.&quot;
                <span className="block text-xs text-muted">{push === "needs-install" ? "On iPhone, add the app to your Home Screen first, then turn this on from there." : push === "denied" ? "Notifications are blocked for this site in your browser settings." : push === "unsupported" ? "This browser can't show notifications." : "Turning it on also turns on notifications for this device."}</span>
              </span>
            </label>
          </div>
        </Card>

        <Card>
          <CardHeader title="Monthly summary email" subtitle="On the 1st of each month, get last month's income, spending, top categories, unusual spending, budgets, goals and upcoming bills." />
          <div className="space-y-3 p-5">
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={!!settings.monthly_email} onChange={(e) => updateSetting({ monthly_email: e.target.checked })} />
              Email me a monthly summary at <b className="break-all">{email}</b>
            </label>
            <Button variant="secondary" size="sm" loading={sendingPreview} onClick={sendPreview}>Send last month&apos;s summary now</Button>
          </div>
        </Card>

        <Card>
          <CardHeader title="Change password" />
          <form onSubmit={changePassword} className="space-y-4 p-5" noValidate>
            <Field label="New password" hint="At least 8 characters, with a letter and a number."><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
            <Field label="Confirm new password"><Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
            {pwError && <Alert>{pwError}</Alert>}
            <Button type="submit" loading={savingPw}>Update password</Button>
          </form>
        </Card>

        <Card>
          <CardHeader title="Your data" subtitle="Download everything you've entered." />
          <div className="flex flex-wrap gap-2 p-5">
            <Button variant="secondary" onClick={() => exportAll("xlsx")} loading={exporting}><Download className="size-4" /> Export all (Excel)</Button>
            <Button variant="secondary" onClick={() => exportAll("csv")} disabled={exporting}><Download className="size-4" /> Transactions (CSV)</Button>
            <Button variant="ghost" onClick={() => { setWipeOpen(true); setWipeText(""); setWipeError(""); }}>Delete my data…</Button>
          </div>
          <p className="px-5 pb-5 text-xs text-muted">No bank linking. No ads. Your data is never sold. <Link href="/privacy" className="text-accent">Privacy</Link></p>
        </Card>

        <Card>
          <CardHeader title="Install the app" />
          <div className="space-y-2 p-5 text-sm text-muted">
            <p className="flex items-start gap-2"><Smartphone className="mt-0.5 size-4 shrink-0" /><span><b className="text-text">iPhone:</b> open this site in Safari, tap Share, then &ldquo;Add to Home Screen&rdquo;.</span></p>
            <p className="flex items-start gap-2"><Monitor className="mt-0.5 size-4 shrink-0" /><span><b className="text-text">Windows:</b> in Chrome or Edge, click the install icon in the address bar (or menu → Apps → Install).</span></p>
          </div>
        </Card>

        <Card className="border-expense/40">
          <CardHeader title="Delete account" subtitle="Permanently deletes your account and every transaction, category, budget, goal and schedule. This cannot be undone." />
          <div className="p-5">
            <Button variant="danger" onClick={() => { setDeleteOpen(true); setConfirmEmail(""); setDeleteError(""); }}>Delete my account</Button>
          </div>
        </Card>
      </div>

      <Modal
        open={wipeOpen}
        onClose={() => setWipeOpen(false)}
        title="Delete all your data?"
        footer={<><Button variant="secondary" onClick={() => setWipeOpen(false)}>Cancel</Button><Button variant="danger" onClick={wipeData} loading={wiping} disabled={wipeText !== "DELETE"}>Delete my data</Button></>}
      >
        <div className="space-y-4 text-sm">
          <p className="text-muted">This permanently deletes every transaction, receipt photo, category, budget, goal, bill and debt. Your login and settings stay. It cannot be undone, so export first if you might want it.</p>
          <p className="text-muted">Type <b className="text-text">DELETE</b> to confirm.</p>
          <Input value={wipeText} onChange={(e) => setWipeText(e.target.value)} placeholder="DELETE" autoComplete="off" />
          {wipeError && <Alert>{wipeError}</Alert>}
        </div>
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete account permanently?"
        footer={<><Button variant="secondary" onClick={() => setDeleteOpen(false)}>Cancel</Button><Button variant="danger" onClick={deleteAccount} loading={deleting} disabled={confirmEmail.trim().toLowerCase() !== email.toLowerCase()}>Delete everything</Button></>}
      >
        <div className="space-y-4 text-sm">
          <p className="text-muted">Consider exporting your data first. To confirm, type your email <b className="text-text">{email}</b> below.</p>
          <Input value={confirmEmail} onChange={(e) => setConfirmEmail(e.target.value)} placeholder={email} autoComplete="off" />
          {deleteError && <Alert>{deleteError}</Alert>}
        </div>
      </Modal>
    </>
  );
}
