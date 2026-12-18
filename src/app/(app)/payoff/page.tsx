"use client";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, BellRing, Check, CreditCard, Pencil, Plus, Trash2, Trophy } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Alert, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Segmented, Select, Spinner, Textarea } from "@/components/ui";
import { TrendArea } from "@/components/charts/charts";
import { createClient } from "@/lib/supabase/client";
import { debtSchema, firstError } from "@/lib/validation";
import { errorMessage } from "@/lib/data";
import { monthDate, simulatePayoff, type Strategy } from "@/lib/payoff";
import { durationLabel } from "@/lib/forecast";
import { DEBT_KIND_LABELS, type Debt, type DebtKind } from "@/lib/types";
import { dueLabel, nextDue } from "@/lib/due-dates";
import { disablePush, enablePush, pushState, testNotification, type PushState } from "@/lib/push-client";
import { todayISO } from "@/lib/periods";
import { CalendarSyncCard } from "@/components/calendar-sync";

const EMPTY = { name: "", kind: "credit_card" as DebtKind, balance: "", apr: "", min_payment: "", due_day: "", remind_days: "1", notes: "" };

export default function PayoffPage() {
  const supabase = createClient();
  const { money, userId, version, notifyChange, settings, setSettings } = useApp();
  const toast = useToast();
  const [debts, setDebts] = useState<Debt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Debt | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Debt | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [extra, setExtra] = useState(String(Number(settings.payoff_extra ?? 0) || ""));
  const [strategy, setStrategy] = useState<Strategy>(settings.payoff_strategy ?? "avalanche");
  const [push, setPush] = useState<PushState>("unsupported");
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => { pushState().then(setPush).catch(() => {}); }, []);

  async function togglePush() {
    setPushBusy(true);
    if (push === "on") {
      await disablePush();
      setPush("off");
      toast("Alerts turned off for this device");
    } else {
      const err = await enablePush(userId);
      if (err) toast(err, "error");
      else { setPush("on"); toast("Alerts are on for this device"); }
    }
    setPushBusy(false);
  }

  async function markPaid(d: Debt) {
    const { error } = await supabase.from("debts").update({ last_paid_on: todayISO() }).eq("id", d.id);
    if (error) return toast(errorMessage(error), "error");
    toast(`${d.name} marked paid for this month`);
    notifyChange();
  }


  useEffect(() => {
    let cancelled = false;
    supabase.from("debts").select("*").order("created_at").then(({ data, error }) => {
      if (cancelled) return;
      if (error) setError(errorMessage(error));
      else setDebts((data ?? []).map((d) => ({ ...d, balance: Number(d.balance), apr: Number(d.apr), min_payment: Number(d.min_payment) })) as Debt[]);
      setLoading(false);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  const extraNum = /^\d{1,10}(\.\d{1,2})?$/.test(extra.trim()) ? Number(extra) : 0;
  const plan = useMemo(() => simulatePayoff(debts, extraNum, strategy), [debts, extraNum, strategy]);
  const other = useMemo(() => simulatePayoff(debts, extraNum, strategy === "avalanche" ? "snowball" : "avalanche"), [debts, extraNum, strategy]);
  const base = useMemo(() => simulatePayoff(debts, 0, strategy, false), [debts, strategy]);
  const chart = useMemo(() => {
    const step = Math.max(1, Math.ceil(plan.balances.length / 60));
    return plan.balances.filter((_, i) => i % step === 0 || i === plan.balances.length - 1).map((b) => ({ label: monthDate(b.month), balance: b.balance }));
  }, [plan]);

  async function savePlan(nextExtra = extra, nextStrategy = strategy) {
    const n = /^\d{1,10}(\.\d{1,2})?$/.test(nextExtra.trim()) ? Number(nextExtra) : nextExtra.trim() === "" ? 0 : null;
    if (n === null) return toast("Extra payment must be a positive number", "error");
    const { error } = await supabase.from("user_settings").update({ payoff_extra: n, payoff_strategy: nextStrategy }).eq("user_id", userId);
    if (error) return toast(errorMessage(error), "error");
    setSettings({ ...settings, payoff_extra: n, payoff_strategy: nextStrategy });
  }

  function openForm(d?: Debt) {
    setFormError("");
    if (d) {
      setEditing(d);
      setForm({ name: d.name, kind: d.kind, balance: d.balance.toFixed(2), apr: String(d.apr), min_payment: d.min_payment.toFixed(2), due_day: d.due_day ? String(d.due_day) : "", remind_days: String(d.remind_days ?? 1), notes: d.notes ?? "" });
    } else {
      setCreating(true);
      setForm(EMPTY);
    }
  }
  const close = () => { setEditing(null); setCreating(false); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const clean = (s: string) => s.replace(/,/g, "");
    const parsed = debtSchema.safeParse({ ...form, balance: clean(form.balance), min_payment: clean(form.min_payment || "0"), apr: form.apr.replace(/%/g, "") });
    if (!parsed.success) return setFormError(firstError(parsed.error));
    setBusy(true);
    const { error } = editing
      ? await supabase.from("debts").update(parsed.data).eq("id", editing.id)
      : await supabase.from("debts").insert({ ...parsed.data, user_id: userId });
    setBusy(false);
    if (error) return setFormError(errorMessage(error));
    toast(editing ? "Debt updated" : "Debt added");
    close();
    notifyChange();
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    const { error } = await supabase.from("debts").delete().eq("id", deleting.id);
    setBusy(false);
    if (error) return toast(errorMessage(error), "error");
    toast("Debt removed");
    setDeleting(null);
    notifyChange();
  }

  const totalBalance = debts.reduce((s, d) => s + d.balance, 0);
  const saved = base.months === null ? null : Math.max(0, base.totalInterest - plan.totalInterest);
  const otherBetter = other.months !== null && plan.months !== null && other.totalInterest + 1 < plan.totalInterest;

  return (
    <>
      <PageHeader title="Payoff planner" subtitle="Plan how to clear EMIs and credit cards using the balances and rates you enter." actions={<Button onClick={() => openForm()}><Plus className="size-4" /> Add debt</Button>} />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {loading ? (
        <div className="flex justify-center py-24"><Spinner /></div>
      ) : debts.length === 0 ? (
        <Card><EmptyState icon={<CreditCard className="size-6" />} title="No debts added" body="Add a credit card, EMI or loan with its balance, yearly interest rate and minimum monthly payment. Nothing is imported." action={<Button onClick={() => openForm()}><Plus className="size-4" /> Add debt</Button>} /></Card>
      ) : (
        <div className="space-y-6">
          <Card className="p-5">
            <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
              <Field label="Extra I can pay each month (on top of minimums)" hint="Leave empty to plan with minimums only.">
                <Input inputMode="decimal" value={extra} placeholder="0.00" onChange={(e) => setExtra(e.target.value)} onBlur={() => savePlan()} />
              </Field>
              <div className="space-y-1.5">
                <span className="text-sm font-medium">Strategy</span>
                <Segmented value={strategy} onChange={(v) => { setStrategy(v); savePlan(extra, v); }} options={[{ value: "avalanche", label: "Highest rate first" }, { value: "snowball", label: "Smallest balance first" }]} />
              </div>
            </div>
            <p className="mt-3 text-xs text-muted">
              {strategy === "avalanche" ? "Avalanche: extra money goes to the highest-interest debt first. This usually costs the least interest." : "Snowball: extra money goes to the smallest balance first. You clear accounts sooner, which many people find motivating."}
              {" "}When a debt is cleared, its minimum payment rolls into the next one.
            </p>
          </Card>

          {debts.some((d) => d.due_day) && (
            <Card className="p-5">
              <div className="flex flex-wrap items-start gap-3">
                <BellRing className="mt-0.5 size-5 shrink-0 text-accent" />
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold">Due-date alerts</h3>
                  <p className="mt-1 text-xs text-muted">
                    {push === "on" ? "On for this device. You'll get a notification around 8 AM on each due day, plus the heads-up you chose for each debt."
                      : push === "needs-install" ? "On iPhone, alerts work once the app is on your Home Screen: tap Share, then \"Add to Home Screen\", open it from there and come back here."
                      : push === "denied" ? "Notifications are blocked for this site. Allow them in your browser or phone settings, then come back here."
                      : push === "unsupported" ? "This browser can't show alerts. Use \"Sync due dates to your calendar\" below instead."
                      : "Get a notification on your phone or computer on each due day. Turn it on once on every device you use."}
                  </p>
                </div>
                {(push === "on" || push === "off") && (
                  <div className="flex gap-2">
                    {push === "on" && <Button variant="secondary" size="sm" onClick={() => testNotification("This is how your due-date alerts will look.").catch(() => toast("Couldn't show a test alert", "error"))}>Send test</Button>}
                    <Button size="sm" variant={push === "on" ? "ghost" : "primary"} loading={pushBusy} onClick={togglePush}>{push === "on" ? "Turn off" : "Turn on alerts"}</Button>
                  </div>
                )}
              </div>
            </Card>
          )}

          {debts.some((d) => d.due_day) && <CalendarSyncCard />}

          {plan.underwater.length > 0 && (
            <Alert tone="warn"><span className="flex items-start gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> The minimum payment on {plan.underwater.join(", ")} doesn&apos;t cover the monthly interest, so that balance grows unless you pay more.</span></Alert>
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="p-4"><div className="text-xs text-muted">Debt-free</div><div className="mt-2 truncate text-lg sm:text-xl font-semibold tabular">{plan.months === null ? "Not reachable" : monthDate(plan.months)}</div><div className="mt-1 text-xs text-muted">{plan.months === null ? "Increase payments" : durationLabel(plan.months)}</div></Card>
            <Card className="p-4"><div className="text-xs text-muted">Total owed now</div><div className="mt-2 truncate text-lg sm:text-xl font-semibold tabular">{money(totalBalance)}</div><div className="mt-1 text-xs text-muted">{debts.length} {debts.length === 1 ? "debt" : "debts"}</div></Card>
            <Card className="p-4"><div className="text-xs text-muted">Monthly payment</div><div className="mt-2 truncate text-lg sm:text-xl font-semibold tabular">{money(plan.monthlyBudget)}</div><div className="mt-1 text-xs text-muted">Minimums + extra</div></Card>
            <Card className="p-4"><div className="text-xs text-muted">Interest you&apos;ll pay</div><div className="mt-2 truncate text-lg sm:text-xl font-semibold tabular text-expense">{plan.months === null ? "—" : money(plan.totalInterest)}</div><div className="mt-1 text-xs text-muted">{saved === null ? "Minimums alone never clear it" : saved > 0 ? `${money(saved)} less than minimums only` : "Same as minimums only"}</div></Card>
          </div>

          {otherBetter && (
            <Alert tone="accent">Switching to <b>{strategy === "avalanche" ? "smallest balance first" : "highest rate first"}</b> would save about {money(plan.totalInterest - other.totalInterest)} in interest{other.months !== plan.months ? ` and finish ${other.months! < plan.months! ? "sooner" : "later"} (${monthDate(other.months!)})` : ""}.</Alert>
          )}

          <div className="grid gap-3 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader title="Balance over time" subtitle="All debts combined, with this plan" />
              <div className="p-5 pt-3"><TrendArea data={chart} dataKey="balance" name="Balance" color="var(--expense)" /></div>
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader title="Payoff order" />
              <ol className="divide-y divide-border px-5 pb-2">
                {plan.debts.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 py-3">
                    {d.order === 1 ? <Trophy className="size-4 shrink-0 text-warn" /> : <span className="w-4 text-center text-xs text-muted tabular">{d.order}</span>}
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{d.name}</div><div className="text-xs text-muted">Interest {money(d.interest)}</div></div>
                    <span className="text-sm tabular">{d.payoffMonth === null ? "Not cleared" : monthDate(d.payoffMonth)}</span>
                  </li>
                ))}
              </ol>
            </Card>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {debts.map((d) => (
              <Card key={d.id} className="p-5">
                <div className="flex items-start gap-2">
                  <div className="flex-1">
                    <div className="flex items-center gap-2"><h3 className="text-sm font-semibold">{d.name}</h3><Badge>{DEBT_KIND_LABELS[d.kind]}</Badge></div>
                    {d.notes && <p className="mt-1 text-xs text-muted">{d.notes}</p>}
                  </div>
                  <button onClick={() => openForm(d)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text" aria-label="Edit debt"><Pencil className="size-4" /></button>
                  <button onClick={() => setDeleting(d)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-expense" aria-label="Delete debt"><Trash2 className="size-4" /></button>
                </div>
                <dl className="mt-4 grid grid-cols-3 gap-2 text-xs">
                  <div><dt className="text-muted">Balance</dt><dd className="mt-0.5 font-medium tabular">{money(d.balance)}</dd></div>
                  <div><dt className="text-muted">Rate / year</dt><dd className="mt-0.5 font-medium tabular">{d.apr}%</dd></div>
                  <div><dt className="text-muted">Minimum</dt><dd className="mt-0.5 font-medium tabular">{money(d.min_payment)}</dd></div>
                </dl>
                {d.due_day && (() => {
                  const info = nextDue(d);
                  return (
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                      <span className={info?.status === "overdue" ? "text-expense" : info?.status === "today" ? "text-warn" : "text-muted"}>
                        Due day {d.due_day}{info ? ` · ${info.status === "later" ? `next ${dueLabel(info).replace(/^due /, "")}` : dueLabel(info)}` : ""}
                      </span>
                      <span className="ml-auto flex gap-1.5">
                        {info && info.status !== "later" && <button onClick={() => markPaid(d)} className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 hover:bg-surface-2"><Check className="size-3.5" /> Mark paid</button>}
                      </span>
                    </div>
                  );
                })()}
              </Card>
            ))}
          </div>
          <p className="text-xs text-muted">Estimates assume interest is charged monthly at the yearly rate ÷ 12 and that you add no new charges. Your lender&apos;s statements are the source of truth. Update balances here when they change.</p>
        </div>
      )}

      <Modal open={creating || !!editing} onClose={close} title={editing ? "Edit debt" : "Add debt"} footer={<><Button variant="secondary" onClick={close}>Cancel</Button><Button type="submit" form="debt-form" loading={busy}>Save</Button></>}>
        <form id="debt-form" onSubmit={save} className="space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name"><Input value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Card ending 1234" /></Field>
            <Field label="Type"><Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as DebtKind })}>{Object.entries(DEBT_KIND_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Current balance"><Input inputMode="decimal" value={form.balance} onChange={(e) => setForm({ ...form, balance: e.target.value })} placeholder="0.00" /></Field>
            <Field label="Interest rate (% per year)"><Input inputMode="decimal" value={form.apr} onChange={(e) => setForm({ ...form, apr: e.target.value })} placeholder="e.g. 36" /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Minimum / EMI per month"><Input inputMode="decimal" value={form.min_payment} onChange={(e) => setForm({ ...form, min_payment: e.target.value })} placeholder="0.00" /></Field>
            <Field label="Due day each month (optional)"><Input inputMode="numeric" value={form.due_day} onChange={(e) => setForm({ ...form, due_day: e.target.value })} placeholder="e.g. 12" /></Field>
          </div>
          {form.due_day.trim() && (
            <Field label="Remind me" hint="You also get an alert on the due day itself.">
              <Select value={form.remind_days} onChange={(e) => setForm({ ...form, remind_days: e.target.value })}>
                <option value="0">Only on the due day</option>
                <option value="1">1 day before</option>
                <option value="2">2 days before</option>
                <option value="3">3 days before</option>
                <option value="5">5 days before</option>
                <option value="7">7 days before</option>
              </Select>
            </Field>
          )}
          <Field label="Notes (optional)"><Textarea rows={2} maxLength={1000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          {formError && <Alert>{formError}</Alert>}
        </form>
      </Modal>
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} loading={busy} title="Remove debt?" body={<>This removes <b>{deleting?.name}</b> from the planner. Your transactions are not affected.</>} />
    </>
  );
}
