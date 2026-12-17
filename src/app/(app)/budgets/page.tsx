"use client";
import { useMemo, useState } from "react";
import { addMonths, endOfMonth, format, startOfMonth, subMonths } from "date-fns";
import { ChevronLeft, ChevronRight, Pencil, PiggyBank, Plus, Trash2, AlertTriangle } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Alert, Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Progress, Select, Spinner } from "@/components/ui";
import { useData } from "@/lib/use-data";
import { createClient } from "@/lib/supabase/client";
import { budgetSchema, firstError } from "@/lib/validation";
import { errorMessage } from "@/lib/data";
import { budgetStatuses } from "@/lib/budget";
import { iso } from "@/lib/periods";
import type { Budget } from "@/lib/types";

export default function BudgetsPage() {
  const supabase = createClient();
  const { money, categories, userId, notifyChange, settings } = useApp();
  const toast = useToast();
  const { transactions, budgets, loading, error } = useData(["transactions", "budgets"]);
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [editing, setEditing] = useState<Budget | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Budget | null>(null);
  const [catId, setCatId] = useState("");
  const [amount, setAmount] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const statuses = useMemo(() => {
    const from = iso(startOfMonth(month));
    const to = iso(endOfMonth(month));
    return budgetStatuses(budgets, transactions.filter((t) => t.transaction_date >= from && t.transaction_date <= to), categories);
  }, [budgets, transactions, categories, month]);

  const usedCats = new Set(budgets.map((b) => b.category_id ?? "overall"));
  const expenseCats = categories.filter((c) => c.kind !== "income");

  function openForm(b?: Budget) {
    setFormError("");
    if (b) {
      setEditing(b);
      setCatId(b.category_id ?? "overall");
      setAmount(Number(b.amount).toFixed(2));
    } else {
      setCreating(true);
      setCatId(usedCats.has("overall") ? expenseCats.find((c) => !usedCats.has(c.id))?.id ?? "" : "overall");
      setAmount("");
    }
  }
  const close = () => { setEditing(null); setCreating(false); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const parsed = budgetSchema.safeParse({ category_id: catId === "overall" ? null : catId || null, amount: amount.replace(/,/g, "") });
    if (!parsed.success) return setFormError(firstError(parsed.error));
    if (!catId) return setFormError("Choose what this budget is for");
    setBusy(true);
    const { error } = editing
      ? await supabase.from("budgets").update({ amount: parsed.data.amount }).eq("id", editing.id)
      : await supabase.from("budgets").insert({ ...parsed.data, user_id: userId });
    setBusy(false);
    if (error) return setFormError(error.code === "23505" ? "A budget for that already exists. Edit it instead." : errorMessage(error));
    toast(editing ? "Budget updated" : "Budget created");
    close();
    notifyChange();
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    const { error } = await supabase.from("budgets").delete().eq("id", deleting.id);
    setBusy(false);
    if (error) return toast(errorMessage(error), "error");
    toast("Budget deleted");
    setDeleting(null);
    notifyChange();
  }

  const isCurrent = format(month, "yyyy-MM") === format(new Date(), "yyyy-MM");
  const over = statuses.filter((s) => s.state === "over");

  return (
    <>
      <PageHeader
        title="Budgets"
        subtitle={`Monthly limits in ${settings.currency}. Progress resets each calendar month.`}
        actions={<Button onClick={() => openForm()}><Plus className="size-4" /> New budget</Button>}
      />
      <div className="mb-4 flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => setMonth((m) => subMonths(m, 1))} aria-label="Previous month"><ChevronLeft className="size-4" /></Button>
        <span className="min-w-32 text-center text-sm font-medium">{format(month, "MMMM yyyy")}</span>
        <Button variant="secondary" size="sm" onClick={() => setMonth((m) => addMonths(m, 1))} aria-label="Next month"><ChevronRight className="size-4" /></Button>
        {!isCurrent && <Button variant="ghost" size="sm" onClick={() => setMonth(startOfMonth(new Date()))}>This month</Button>}
      </div>
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {over.length > 0 && (
        <div className="mb-4 space-y-2">
          {over.map((s) => (
            <Alert key={s.budget.id}><span className="flex items-center gap-2"><AlertTriangle className="size-4" /> {s.name}: over budget by {money(-s.remaining)}</span></Alert>
          ))}
        </div>
      )}
      {loading ? (
        <div className="flex justify-center py-24"><Spinner /></div>
      ) : statuses.length === 0 ? (
        <Card><EmptyState icon={<PiggyBank className="size-6" />} title="No budgets yet" body="Set an overall monthly limit, or limits for specific categories." action={<Button onClick={() => openForm()}><Plus className="size-4" /> Create budget</Button>} /></Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {statuses.map((s) => (
            <Card key={s.budget.id} className={`p-5 ${s.budget.category_id === null ? "md:col-span-2" : ""}`}>
              <div className="flex items-center gap-2">
                <span className="size-2.5 rounded-full" style={{ background: s.color }} />
                <span className="flex-1 text-sm font-semibold">{s.name}</span>
                {s.state === "over" ? <Badge tone="expense">Over budget</Badge> : s.state === "warn" ? <Badge tone="warn">{Math.round(s.percent)}% used</Badge> : <Badge>{Math.round(s.percent)}% used</Badge>}
                <button onClick={() => openForm(s.budget)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text" aria-label="Edit budget"><Pencil className="size-4" /></button>
                <button onClick={() => setDeleting(s.budget)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-expense" aria-label="Delete budget"><Trash2 className="size-4" /></button>
              </div>
              <div className="mt-3 flex items-baseline justify-between text-sm tabular">
                <span><b className="text-lg">{money(s.spent)}</b> <span className="text-muted">spent of {money(s.budget.amount)}</span></span>
                <span className={s.remaining < 0 ? "text-expense font-medium" : "text-muted"}>{s.remaining < 0 ? `${money(-s.remaining)} over` : `${money(s.remaining)} left`}</span>
              </div>
              <Progress className="mt-2" value={s.percent} tone={s.state === "over" ? "expense" : s.state === "warn" ? "warn" : "accent"} />
            </Card>
          ))}
        </div>
      )}

      <Modal open={creating || !!editing} onClose={close} title={editing ? "Edit budget" : "New monthly budget"} footer={<><Button variant="secondary" onClick={close}>Cancel</Button><Button type="submit" form="budget-form" loading={busy}>Save</Button></>}>
        <form id="budget-form" onSubmit={save} className="space-y-4" noValidate>
          <Field label="Budget for">
            <Select value={catId} onChange={(e) => setCatId(e.target.value)} disabled={!!editing}>
              <option value="" disabled>Choose…</option>
              <option value="overall" disabled={!editing && usedCats.has("overall")}>Overall monthly spending</option>
              {expenseCats.map((c) => (
                <option key={c.id} value={c.id} disabled={!editing && usedCats.has(c.id)}>{c.name}</option>
              ))}
            </Select>
          </Field>
          <Field label={`Monthly amount (${settings.currency})`}>
            <Input inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          {expenseCats.length === 0 && <p className="text-xs text-muted">Create categories to set category-specific budgets.</p>}
          {formError && <Alert>{formError}</Alert>}
        </form>
      </Modal>
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} loading={busy} title="Delete budget?" body="Your transactions are not affected." />
    </>
  );
}
