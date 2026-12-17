"use client";
import { useMemo, useState } from "react";
import { CheckCircle2, Pencil, Plus, Target, Trash2, CalendarClock } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Alert, Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Progress, Spinner, Textarea } from "@/components/ui";
import { useData } from "@/lib/use-data";
import { createClient } from "@/lib/supabase/client";
import { goalSchema, firstError } from "@/lib/validation";
import { errorMessage } from "@/lib/data";
import { goalStats } from "@/lib/calc";
import { goalForecast, savingsTrend } from "@/lib/forecast";
import { GoalForecastBlock, SavingsPaceCard } from "@/components/savings-pace";
import { cents } from "@/lib/format";
import type { SavingsGoal } from "@/lib/types";

export default function GoalsPage() {
  const supabase = createClient();
  const { money, date, userId, notifyChange, settings } = useApp();
  const toast = useToast();
  const { goals, transactions, loading, error } = useData(["goals", "transactions"]);
  const { categories } = useApp();
  const trend = useMemo(() => savingsTrend(transactions, categories), [transactions, categories]);
  const [editing, setEditing] = useState<SavingsGoal | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<SavingsGoal | null>(null);
  const [contrib, setContrib] = useState<SavingsGoal | null>(null);
  const [form, setForm] = useState({ name: "", target_amount: "", current_amount: "0", target_date: "", description: "" });
  const [contribAmt, setContribAmt] = useState("");
  const [contribMode, setContribMode] = useState<"add" | "withdraw">("add");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  function openForm(g?: SavingsGoal) {
    setFormError("");
    if (g) {
      setEditing(g);
      setForm({ name: g.name, target_amount: g.target_amount.toFixed(2), current_amount: g.current_amount.toFixed(2), target_date: g.target_date ?? "", description: g.description ?? "" });
    } else {
      setCreating(true);
      setForm({ name: "", target_amount: "", current_amount: "0", target_date: "", description: "" });
    }
  }
  const close = () => { setEditing(null); setCreating(false); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const parsed = goalSchema.safeParse({ ...form, target_amount: form.target_amount.replace(/,/g, ""), current_amount: (form.current_amount || "0").replace(/,/g, "") });
    if (!parsed.success) return setFormError(firstError(parsed.error));
    setBusy(true);
    const { error } = editing
      ? await supabase.from("savings_goals").update(parsed.data).eq("id", editing.id)
      : await supabase.from("savings_goals").insert({ ...parsed.data, user_id: userId });
    setBusy(false);
    if (error) return setFormError(errorMessage(error));
    toast(editing ? "Goal updated" : "Goal created");
    close();
    notifyChange();
  }

  async function saveContribution(e: React.FormEvent) {
    e.preventDefault();
    if (!contrib) return;
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(contribAmt.trim()) || Number(contribAmt) <= 0) return setFormError("Enter a positive amount");
    const delta = Number(contribAmt) * (contribMode === "add" ? 1 : -1);
    const next = cents(contrib.current_amount + delta);
    if (next < 0) return setFormError("You can't withdraw more than is saved");
    setBusy(true);
    const { error } = await supabase.from("savings_goals").update({ current_amount: next }).eq("id", contrib.id);
    setBusy(false);
    if (error) return setFormError(errorMessage(error));
    toast(contribMode === "add" ? "Savings added" : "Withdrawal recorded");
    setContrib(null);
    notifyChange();
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    const { error } = await supabase.from("savings_goals").delete().eq("id", deleting.id);
    setBusy(false);
    if (error) return toast(errorMessage(error), "error");
    toast("Goal deleted");
    setDeleting(null);
    notifyChange();
  }

  return (
    <>
      <PageHeader title="Savings goals" subtitle="Track progress toward the things you're saving for." actions={<Button onClick={() => openForm()}><Plus className="size-4" /> New goal</Button>} />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {loading ? (
        <div className="flex justify-center py-24"><Spinner /></div>
      ) : goals.length === 0 ? (
        <Card><EmptyState icon={<Target className="size-6" />} title="No savings goals yet" body="Create a goal with your own target amount and date." action={<Button onClick={() => openForm()}><Plus className="size-4" /> Create goal</Button>} /></Card>
      ) : (
        <>
        <div className="mb-4"><SavingsPaceCard trend={trend} /></div>
        <div className="grid gap-3 md:grid-cols-2">
          {goals.map((g) => {
            const s = goalStats(g);
            return (
              <Card key={g.id} className="flex flex-col p-5">
                <div className="flex items-start gap-2">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold">{g.name}</h3>
                      {s.complete ? <Badge tone="income"><CheckCircle2 className="mr-1 size-3" />Completed</Badge> : s.overdue ? <Badge tone="warn">Past target date</Badge> : <Badge>In progress</Badge>}
                    </div>
                    {g.description && <p className="mt-1 text-xs text-muted">{g.description}</p>}
                  </div>
                  <button onClick={() => openForm(g)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text" aria-label="Edit goal"><Pencil className="size-4" /></button>
                  <button onClick={() => setDeleting(g)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-expense" aria-label="Delete goal"><Trash2 className="size-4" /></button>
                </div>
                <div className="mt-4 flex items-baseline justify-between tabular">
                  <span className="text-lg font-semibold">{money(s.current)}</span>
                  <span className="text-sm text-muted">of {money(s.target)}</span>
                </div>
                <Progress className="mt-2" value={s.progress} tone={s.complete ? "income" : "accent"} />
                <dl className="mt-4 grid grid-cols-3 gap-2 text-xs">
                  <div><dt className="text-muted">Progress</dt><dd className="mt-0.5 font-medium tabular">{s.progress.toFixed(1)}%</dd></div>
                  <div><dt className="text-muted">Remaining</dt><dd className="mt-0.5 font-medium tabular">{money(s.remaining)}</dd></div>
                  <div><dt className="text-muted">Monthly target</dt><dd className="mt-0.5 font-medium tabular">{s.complete ? "—" : s.monthly !== null ? money(s.monthly) : "No date"}</dd></div>
                </dl>
                {g.target_date && <p className="mt-3 flex items-center gap-1 text-xs text-muted"><CalendarClock className="size-3.5" /> Target {date(g.target_date)}</p>}
                <GoalForecastBlock f={goalForecast(g, trend)} trend={trend} />
                <div className="mt-4 flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => { setContrib(g); setContribMode("add"); setContribAmt(""); setFormError(""); }}>Add savings</Button>
                  <Button size="sm" variant="ghost" disabled={g.current_amount <= 0} onClick={() => { setContrib(g); setContribMode("withdraw"); setContribAmt(""); setFormError(""); }}>Withdraw</Button>
                </div>
              </Card>
            );
          })}
        </div>
        </>
      )}

      <Modal open={creating || !!editing} onClose={close} title={editing ? "Edit goal" : "New savings goal"} footer={<><Button variant="secondary" onClick={close}>Cancel</Button><Button type="submit" form="goal-form" loading={busy}>Save</Button></>}>
        <form id="goal-form" onSubmit={save} className="space-y-4" noValidate>
          <Field label="Goal name"><Input value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Emergency fund" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Target amount (${settings.currency})`}><Input inputMode="decimal" placeholder="0.00" value={form.target_amount} onChange={(e) => setForm({ ...form, target_amount: e.target.value })} /></Field>
            <Field label="Saved so far"><Input inputMode="decimal" placeholder="0.00" value={form.current_amount} onChange={(e) => setForm({ ...form, current_amount: e.target.value })} /></Field>
          </div>
          <Field label="Target date (optional)" hint="Used to calculate a monthly savings target."><Input type="date" value={form.target_date} onChange={(e) => setForm({ ...form, target_date: e.target.value })} /></Field>
          <Field label="Description (optional)"><Textarea value={form.description} maxLength={1000} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          {formError && <Alert>{formError}</Alert>}
        </form>
      </Modal>

      <Modal open={!!contrib} onClose={() => setContrib(null)} title={contribMode === "add" ? `Add to ${contrib?.name}` : `Withdraw from ${contrib?.name}`} footer={<><Button variant="secondary" onClick={() => setContrib(null)}>Cancel</Button><Button type="submit" form="contrib-form" loading={busy}>Save</Button></>}>
        <form id="contrib-form" onSubmit={saveContribution} className="space-y-4" noValidate>
          <Field label={`Amount (${settings.currency})`} hint={contrib ? `Currently saved: ${money(contrib.current_amount)}` : undefined}>
            <Input inputMode="decimal" placeholder="0.00" value={contribAmt} onChange={(e) => setContribAmt(e.target.value)} />
          </Field>
          {formError && <Alert>{formError}</Alert>}
        </form>
      </Modal>

      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} loading={busy} title="Delete goal?" body={<>This permanently deletes <b className="text-text">{deleting?.name}</b>.</>} />
    </>
  );
}
