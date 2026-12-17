"use client";
import { useMemo, useState } from "react";
import { Search, Pencil, Trash2, Download, Plus, ArrowLeftRight, Repeat, Paperclip } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { PeriodFilter } from "@/components/period-filter";
import { TransactionModal } from "@/components/transaction-form";
import { Button, Card, ConfirmDialog, EmptyState, Input, PageHeader, Segmented, Select, Spinner, Alert } from "@/components/ui";
import { useData } from "@/lib/use-data";
import { createClient } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/data";
import { totals } from "@/lib/calc";
import { rangeFor, type DateRange, type PeriodKey } from "@/lib/periods";
import type { Transaction } from "@/lib/types";
import { downloadCSV, downloadXLSX } from "@/lib/export";
import { transactionRows, TX_HEADERS } from "@/lib/rows";
import { openReceipt, removeReceipt } from "@/lib/receipts";

type PeriodOrAll = PeriodKey | "all";

export default function TransactionsPage() {
  const supabase = createClient();
  const { money, date, categories, notifyChange, openAdd, settings } = useApp();
  const toast = useToast();
  const { transactions, loading, error } = useData(["transactions"]);
  const [q, setQ] = useState("");
  const [type, setType] = useState<"all" | "income" | "expense">("all");
  const [cat, setCat] = useState("all");
  const [period, setPeriod] = useState<PeriodOrAll>("all");
  const [custom, setCustom] = useState<DateRange>(rangeFor("month"));
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(100);

  const filtered = useMemo(() => {
    const r = period === "all" ? null : rangeFor(period, custom);
    const needle = q.trim().toLowerCase();
    return transactions.filter((t) => {
      if (type !== "all" && t.type !== type) return false;
      if (cat === "none" ? t.category_id !== null : cat !== "all" && t.category_id !== cat) return false;
      if (r && (t.transaction_date < r.from || t.transaction_date > r.to)) return false;
      if (needle) {
        const c = categories.find((x) => x.id === t.category_id)?.name ?? "";
        const hay = `${t.description} ${t.notes ?? ""} ${t.payment_method ?? ""} ${c} ${t.amount}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [transactions, q, type, cat, period, custom, categories]);

  const sum = totals(filtered);
  const groups = useMemo(() => {
    const m = new Map<string, Transaction[]>();
    for (const t of filtered.slice(0, limit)) {
      const arr = m.get(t.transaction_date) ?? [];
      arr.push(t);
      m.set(t.transaction_date, arr);
    }
    return [...m.entries()];
  }, [filtered, limit]);

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    const { error } = await supabase.from("transactions").delete().eq("id", deleting.id);
    setBusy(false);
    if (error) return toast(errorMessage(error), "error");
    await removeReceipt(supabase, deleting.receipt_path);
    toast("Transaction deleted");
    setDeleting(null);
    notifyChange();
  }

  const exportRows = () => transactionRows(filtered, categories, settings.currency);

  return (
    <>
      <PageHeader
        title="Transactions"
        subtitle={`${filtered.length} shown · Income ${money(sum.income)} · Expenses ${money(sum.expense)}`}
        actions={
          <>
            <Button variant="secondary" size="sm" disabled={!filtered.length} onClick={() => downloadCSV(`transactions-${new Date().toISOString().slice(0, 10)}.csv`, exportRows(), TX_HEADERS)}>
              <Download className="size-4" /> CSV
            </Button>
            <Button variant="secondary" size="sm" disabled={!filtered.length} onClick={() => downloadXLSX(`transactions-${new Date().toISOString().slice(0, 10)}.xlsx`, [{ name: "Transactions", rows: exportRows(), headers: TX_HEADERS, moneyColumns: ["Amount"] }])}>
              <Download className="size-4" /> Excel
            </Button>
            <Button size="sm" onClick={() => openAdd("expense")}><Plus className="size-4" /> Add</Button>
          </>
        }
      />

      <Card className="mb-4 p-3 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input placeholder="Search description, notes, category, amount" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" aria-label="Search transactions" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented value={type} onChange={setType} options={[{ value: "all", label: "All" }, { value: "expense", label: "Expenses" }, { value: "income", label: "Income" }]} />
            <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-auto min-w-36" aria-label="Category">
              <option value="all">All categories</option>
              <option value="none">Uncategorized</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Select value={period === "all" ? "all" : "range"} onChange={(e) => setPeriod(e.target.value === "all" ? "all" : "month")} className="w-auto" aria-label="Date filter">
              <option value="all">All dates</option>
              <option value="range">Date range…</option>
            </Select>
            {period !== "all" && <PeriodFilter period={period} setPeriod={setPeriod} custom={custom} setCustom={setCustom} />}
          </div>
        </div>
      </Card>

      {error && <div className="mb-4"><Alert>{error}</Alert></div>}

      {loading ? (
        <div className="flex justify-center py-24"><Spinner /></div>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ArrowLeftRight className="size-6" />}
            title={transactions.length ? "No matching transactions" : "No transactions yet"}
            body={transactions.length ? "Try a different search or filter." : "Add your first income or expense."}
            action={!transactions.length && <Button onClick={() => openAdd("expense")}><Plus className="size-4" /> Add transaction</Button>}
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {groups.map(([day, items]) => (
            <Card key={day}>
              <div className="flex items-center justify-between border-b border-border px-4 py-2.5 text-xs font-medium text-muted">
                <span>{date(day)}</span>
                <span className="tabular">{money(totals(items).net, { sign: true })}</span>
              </div>
              <ul className="divide-y divide-border">
                {items.map((t) => {
                  const c = categories.find((x) => x.id === t.category_id);
                  return (
                    <li key={t.id} className="group flex items-center gap-3 px-4 py-3">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: c?.color ?? "#94a3b8" }} />
                      <button className="min-w-0 flex-1 text-left" onClick={() => setEditing(t)}>
                        <div className="flex items-center gap-1.5 truncate text-sm font-medium">
                          {t.description} {t.recurring_id && <Repeat className="size-3 text-muted" aria-label="From recurring schedule" />}
                          {t.receipt_path && <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); openReceipt(supabase, t.receipt_path!).catch((err) => toast(errorMessage(err), "error")); }} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); openReceipt(supabase, t.receipt_path!).catch((err) => toast(errorMessage(err), "error")); } }} className="text-accent hover:text-text" aria-label="View receipt" title="View receipt"><Paperclip className="size-3.5" /></span>}
                        </div>
                        <div className="truncate text-xs text-muted">
                          {c?.name ?? "Uncategorized"}{t.payment_method ? ` · ${t.payment_method}` : ""}{t.notes ? ` · ${t.notes}` : ""}
                        </div>
                      </button>
                      <span className={`text-sm font-semibold tabular ${t.type === "income" ? "text-income" : ""}`}>
                        {t.type === "income" ? "+" : "−"}{money(t.amount)}
                      </span>
                      <div className="flex gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition">
                        <button onClick={() => setEditing(t)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text" aria-label="Edit"><Pencil className="size-4" /></button>
                        <button onClick={() => setDeleting(t)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-expense" aria-label="Delete"><Trash2 className="size-4" /></button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}
          {filtered.length > limit && (
            <div className="flex justify-center"><Button variant="secondary" onClick={() => setLimit((l) => l + 100)}>Show more</Button></div>
          )}
        </div>
      )}

      <TransactionModal open={!!editing} onClose={() => setEditing(null)} initial={editing} />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
        loading={busy}
        title="Delete transaction?"
        body={deleting && <>This permanently deletes <b className="text-text">{deleting.description}</b> ({money(deleting.amount)}).</>}
      />
    </>
  );
}
