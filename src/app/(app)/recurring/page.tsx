"use client";
import { useState } from "react";
import { Pause, Pencil, Play, Plus, Repeat, Trash2, CheckCircle2, SkipForward } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Alert, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Segmented, Select, Spinner, Textarea } from "@/components/ui";
import { useData } from "@/lib/use-data";
import { CategorySelect, resolveCategory } from "@/components/category-select";
import { createClient } from "@/lib/supabase/client";
import { recurringSchema, firstError } from "@/lib/validation";
import { errorMessage } from "@/lib/data";
import { todayISO } from "@/lib/periods";
import { FREQUENCY_LABELS, type Frequency, type RecurringTransaction, type TxType } from "@/lib/types";

const empty = { type: "expense" as TxType, amount: "", category_id: "", description: "", payment_method: "", notes: "", frequency: "monthly" as Frequency, start_date: todayISO(), end_date: "" };

export default function RecurringPage() {
  const supabase = createClient();
  const { money, date, categories, userId, notifyChange, settings, refreshCategories } = useApp();
  const [newCat, setNewCat] = useState("");
  const toast = useToast();
  const { recurring, loading, error } = useData(["recurring"]);
  const [editing, setEditing] = useState<RecurringTransaction | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<RecurringTransaction | null>(null);
  const [confirming, setConfirming] = useState<RecurringTransaction | null>(null);
  const [confirmDate, setConfirmDate] = useState("");
  const [form, setForm] = useState(empty);
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const today = todayISO();
  const due = recurring.filter((r) => r.is_active && r.next_due_date <= today);

  function openForm(r?: RecurringTransaction) {
    setFormError("");
    if (r) {
      setEditing(r);
      setForm({ type: r.type, amount: r.amount.toFixed(2), category_id: r.category_id ?? "", description: r.description, payment_method: r.payment_method ?? "", notes: r.notes ?? "", frequency: r.frequency, start_date: r.next_due_date, end_date: r.end_date ?? "" });
    } else {
      setCreating(true);
      setNewCat("");
      setForm({ ...empty, start_date: todayISO() });
    }
  }
  const close = () => { setEditing(null); setCreating(false); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const pre = recurringSchema.safeParse({ ...form, amount: form.amount.replace(/,/g, ""), category_id: null });
    if (!pre.success) return setFormError(firstError(pre.error));
    setBusy(true);
    const cat = await resolveCategory(supabase, userId, form.category_id, newCat, categories, form.type);
    if (cat.error) {
      setBusy(false);
      return setFormError(cat.error);
    }
    if (cat.created) refreshCategories();
    const { start_date, ...rest } = { ...pre.data, category_id: cat.id };
    const { error } = editing
      ? await supabase.from("recurring_transactions").update({ ...rest, next_due_date: start_date, start_date: start_date < editing.start_date ? start_date : editing.start_date }).eq("id", editing.id)
      : await supabase.from("recurring_transactions").insert({ ...rest, start_date, next_due_date: start_date, user_id: userId, is_active: true });
    setBusy(false);
    if (error) return setFormError(errorMessage(error));
    toast(editing ? "Schedule updated" : "Schedule created. You'll be asked to confirm each occurrence.");
    close();
    notifyChange();
  }

  async function toggle(r: RecurringTransaction) {
    const { error } = await supabase.from("recurring_transactions").update({ is_active: !r.is_active }).eq("id", r.id);
    if (error) return toast(errorMessage(error), "error");
    toast(r.is_active ? "Schedule paused" : "Schedule resumed");
    notifyChange();
  }

  async function record() {
    if (!confirming) return;
    setBusy(true);
    const { error } = await supabase.rpc("record_recurring_occurrence", { p_recurring_id: confirming.id, p_date: confirmDate || null });
    setBusy(false);
    if (error) return toast(errorMessage(error), "error");
    toast("Transaction recorded");
    setConfirming(null);
    notifyChange();
  }

  async function skip(r: RecurringTransaction) {
    const { error } = await supabase.rpc("skip_recurring_occurrence", { p_recurring_id: r.id });
    if (error) return toast(errorMessage(error), "error");
    toast("Occurrence skipped");
    notifyChange();
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    const { error } = await supabase.from("recurring_transactions").delete().eq("id", deleting.id);
    setBusy(false);
    if (error) return toast(errorMessage(error), "error");
    toast("Schedule deleted");
    setDeleting(null);
    notifyChange();
  }


  return (
    <>
      <PageHeader
        title="Recurring"
        subtitle="Schedules never post automatically. When an item is due, you review and confirm it."
        actions={<Button onClick={() => openForm()}><Plus className="size-4" /> New schedule</Button>}
      />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {loading ? (
        <div className="flex justify-center py-24"><Spinner /></div>
      ) : (
        <div className="space-y-6">
          {due.length > 0 && (
            <Card>
              <CardHeader title={`Due for review (${due.length})`} subtitle="Confirm to record the transaction, or skip this occurrence." />
              <ul className="divide-y divide-border px-5 pb-2 pt-2">
                {due.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{r.description}</div>
                      <div className="text-xs text-muted">Due {date(r.next_due_date)} · {FREQUENCY_LABELS[r.frequency]}</div>
                    </div>
                    <span className={`text-sm font-semibold tabular ${r.type === "income" ? "text-income" : ""}`}>{r.type === "income" ? "+" : "−"}{money(r.amount)}</span>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => { setConfirming(r); setConfirmDate(r.next_due_date); }}><CheckCircle2 className="size-4" /> Confirm</Button>
                      <Button size="sm" variant="ghost" onClick={() => skip(r)}><SkipForward className="size-4" /> Skip</Button>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader title="All schedules" />
            {recurring.length === 0 ? (
              <EmptyState icon={<Repeat className="size-6" />} title="No recurring schedules" body="Set up rent, salary, subscriptions and other repeating items. Nothing is recorded until you confirm it." />
            ) : (
              <ul className="divide-y divide-border px-5 pb-2 pt-2">
                {recurring.map((r) => {
                  const c = categories.find((x) => x.id === r.category_id);
                  return (
                    <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-sm font-medium">
                          {r.description}
                          {!r.is_active && <Badge tone="warn">Paused</Badge>}
                        </div>
                        <div className="text-xs text-muted">
                          {FREQUENCY_LABELS[r.frequency]} · {c?.name ?? "Uncategorized"} · {r.is_active ? `Next ${date(r.next_due_date)}` : "Not scheduled"}
                          {r.end_date ? ` · Ends ${date(r.end_date)}` : ""}
                        </div>
                      </div>
                      <span className={`text-sm font-semibold tabular ${r.type === "income" ? "text-income" : ""}`}>{r.type === "income" ? "+" : "−"}{money(r.amount)}</span>
                      <div className="flex gap-0.5">
                        <button onClick={() => toggle(r)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text" aria-label={r.is_active ? "Pause" : "Resume"}>{r.is_active ? <Pause className="size-4" /> : <Play className="size-4" />}</button>
                        <button onClick={() => openForm(r)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text" aria-label="Edit"><Pencil className="size-4" /></button>
                        <button onClick={() => setDeleting(r)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-expense" aria-label="Delete"><Trash2 className="size-4" /></button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      )}

      <Modal open={creating || !!editing} onClose={close} title={editing ? "Edit schedule" : "New recurring schedule"} footer={<><Button variant="secondary" onClick={close}>Cancel</Button><Button type="submit" form="rec-form" loading={busy}>Save</Button></>}>
        <form id="rec-form" onSubmit={save} className="space-y-4" noValidate>
          <Segmented value={form.type} onChange={(v) => setForm({ ...form, type: v, category_id: "" })} options={[{ value: "expense", label: "Expense" }, { value: "income", label: "Income" }]} className="w-full [&>button]:flex-1" />
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Amount (${settings.currency})`}><Input inputMode="decimal" placeholder="0.00" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
            <Field label="Frequency">
              <Select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as Frequency })}>
                {(Object.keys(FREQUENCY_LABELS) as Frequency[]).map((f) => <option key={f} value={f}>{FREQUENCY_LABELS[f]}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Description"><Input value={form.description} maxLength={200} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="e.g. Rent" /></Field>
          <Field label="Category">
            <CategorySelect value={form.category_id} onChange={(v) => setForm({ ...form, category_id: v })} newName={newCat} onNewName={setNewCat} categories={categories} type={form.type} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={editing ? "Next due date" : "First due date"}><Input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} /></Field>
            <Field label="End date (optional)"><Input type="date" value={form.end_date} min={form.start_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} /></Field>
          </div>
          <Field label="Payment method (optional)"><Input value={form.payment_method} maxLength={50} onChange={(e) => setForm({ ...form, payment_method: e.target.value })} /></Field>
          <Field label="Notes (optional)"><Textarea value={form.notes} maxLength={1000} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          {formError && <Alert>{formError}</Alert>}
        </form>
      </Modal>

      <Modal open={!!confirming} onClose={() => setConfirming(null)} title="Confirm recurring transaction" footer={<><Button variant="secondary" onClick={() => setConfirming(null)}>Cancel</Button><Button onClick={record} loading={busy}>Record transaction</Button></>}>
        {confirming && (
          <div className="space-y-4 text-sm">
            <p>Record <b>{confirming.description}</b> for <b className="tabular">{money(confirming.amount)}</b> as {confirming.type === "income" ? "income" : "an expense"}?</p>
            <Field label="Transaction date"><Input type="date" value={confirmDate} onChange={(e) => setConfirmDate(e.target.value)} /></Field>
            <p className="text-xs text-muted">The next occurrence will move to the following {FREQUENCY_LABELS[confirming.frequency].toLowerCase()} date.</p>
          </div>
        )}
      </Modal>
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} loading={busy} title="Delete schedule?" body="Transactions already recorded from this schedule are kept." />
    </>
  );
}
