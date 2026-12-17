"use client";
import { useEffect, useState } from "react";
import { format, subDays } from "date-fns";
import { createClient } from "@/lib/supabase/client";
import { transactionSchema, firstError } from "@/lib/validation";
import type { Transaction, TxType } from "@/lib/types";
import { todayISO } from "@/lib/periods";
import { errorMessage } from "@/lib/data";
import { useApp } from "./app-context";
import { useToast } from "./toast";
import { Alert, Button, Field, Input, Modal, Segmented, Textarea } from "./ui";
import { CategorySelect, resolveCategory } from "./category-select";
import { Paperclip, X } from "lucide-react";
import { openReceipt, receiptProblem, removeReceipt, uploadReceipt, RECEIPT_ACCEPT } from "@/lib/receipts";

const PAYMENT_METHODS = ["Cash", "Debit card", "Credit card", "Bank transfer", "Mobile payment", "Check", "Other"];

type Props = { open: boolean; onClose: () => void; initial?: Transaction | null; defaultType?: TxType };

export function TransactionModal(props: Props) {
  // Mount the form fresh on every open so it starts from clean state.
  return props.open ? <TransactionModalInner {...props} /> : null;
}

function TransactionModalInner({ open, onClose, initial, defaultType = "expense" }: Props) {
  const supabase = createClient();
  const { userId, categories, notifyChange, settings, refreshCategories } = useApp();
  const toast = useToast();
  const [type, setType] = useState<TxType>(initial?.type ?? defaultType);
  const [amount, setAmount] = useState(initial ? Number(initial.amount).toFixed(2) : "");
  const lastKey = (t: TxType) => `lastCategory:${userId}:${t}`;
  const remembered = (t: TxType) => {
    if (typeof window === "undefined") return "";
    const v = window.localStorage.getItem(lastKey(t)) ?? "";
    return categories.some((c) => c.id === v) ? v : "";
  };
  const [categoryId, setCategoryId] = useState(initial ? initial.category_id ?? "" : remembered(defaultType));
  const [history, setHistory] = useState<{ description: string; category_id: string | null; type: TxType }[]>([]);
  const [addAnother, setAddAnother] = useState(false);
  const [newCat, setNewCat] = useState("");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [date, setDate] = useState(initial?.transaction_date ?? todayISO());
  const [payment, setPayment] = useState(initial?.payment_method ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [dropReceipt, setDropReceipt] = useState(false);
  const existingReceipt = dropReceipt ? null : initial?.receipt_path ?? null;


  useEffect(() => {
    let cancelled = false;
    supabase.from("transactions").select("description, category_id, type").order("created_at", { ascending: false }).limit(300).then(({ data }) => {
      if (cancelled || !data) return;
      const seen = new Set<string>();
      setHistory(data.filter((d) => { const k = d.description.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }) as typeof history);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onDescription(v: string) {
    setDescription(v);
    // Picking a previous description fills in the category you used last time.
    const match = history.find((h) => h.type === type && h.description.toLowerCase() === v.trim().toLowerCase());
    if (match?.category_id && categories.some((c) => c.id === match.category_id)) setCategoryId(match.category_id);
  }

  function pick(f?: File) {
    if (!f) return;
    const problem = receiptProblem(f);
    if (problem) return setError(problem);
    setError("");
    setFile(f);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const pre = transactionSchema.safeParse({
      type, amount: amount.replace(/,/g, ""), category_id: null, description, transaction_date: date, payment_method: payment, notes,
    });
    if (!pre.success) return setError(firstError(pre.error));
    setSaving(true);
    const cat = await resolveCategory(supabase, userId, categoryId, newCat, categories, type);
    if (cat.error) {
      setSaving(false);
      return setError(cat.error);
    }
    if (cat.created) refreshCategories();
    const parsed = transactionSchema.safeParse({
      type,
      amount: amount.replace(/,/g, ""),
      category_id: cat.id,
      description,
      transaction_date: date,
      payment_method: payment,
      notes,
    });
    if (!parsed.success) {
      setSaving(false);
      return setError(firstError(parsed.error));
    }
    const q = initial
      ? supabase.from("transactions").update(parsed.data).eq("id", initial.id).select("id").single()
      : supabase.from("transactions").insert({ ...parsed.data, user_id: userId }).select("id").single();
    const { data: row, error: err } = await q;
    if (err || !row) {
      setSaving(false);
      return setError(errorMessage(err));
    }
    let receiptWarning = "";
    const oldPath = initial?.receipt_path ?? null;
    try {
      if (file) {
        const path = await uploadReceipt(supabase, userId, row.id, file);
        const { error: e2 } = await supabase.from("transactions").update({ receipt_path: path }).eq("id", row.id);
        if (e2) { await removeReceipt(supabase, path); throw e2; }
        await removeReceipt(supabase, oldPath);
      } else if (dropReceipt && oldPath) {
        const { error: e2 } = await supabase.from("transactions").update({ receipt_path: null }).eq("id", row.id);
        if (e2) throw e2;
        await removeReceipt(supabase, oldPath);
      }
    } catch (e) {
      receiptWarning = `Saved, but the receipt couldn't be updated: ${errorMessage(e)}`;
    }
    setSaving(false);
    if (cat.id) window.localStorage.setItem(lastKey(type), cat.id);
    if (receiptWarning) toast(receiptWarning, "error");
    else toast(initial ? "Transaction updated" : type === "income" ? "Income added" : "Expense added");
    notifyChange();
    if (addAnother && !initial) {
      // Keep type, date, category and payment method; clear the rest for the next entry.
      setAddAnother(false);
      if (cat.id) setCategoryId(cat.id);
      setNewCat("");
      setAmount("");
      setDescription("");
      setNotes("");
      setFile(null);
      document.getElementById("tx-amount")?.focus();
      return;
    }
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? "Edit transaction" : "New transaction"}
      footer={
        <>
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          {!initial && <Button variant="secondary" type="submit" form="tx-form" disabled={saving} onClick={() => setAddAnother(true)}>Save &amp; add another</Button>}
          <Button type="submit" form="tx-form" loading={saving} onClick={() => setAddAnother(false)}>{initial ? "Save changes" : "Add"}</Button>
        </>
      }
    >
      <form id="tx-form" onSubmit={submit} className="space-y-4" noValidate>
        <Segmented
          value={type}
          onChange={(v) => {
            setType(v);
            const c = categories.find((x) => x.id === categoryId);
            if ((c && c.kind !== "both" && c.kind !== v) || (v === "income" && categoryId.startsWith("quick:")) || (!initial && !categoryId)) setCategoryId(remembered(v));
          }}
          options={[
            { value: "expense", label: "Expense" },
            { value: "income", label: "Income" },
          ]}
          className="w-full [&>button]:flex-1"
        />
        <Field label={`Amount (${settings.currency})`}>
          <Input id="tx-amount" data-autofocus={!initial ? "" : undefined} inputMode="decimal" autoComplete="off" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} required className="text-lg font-semibold tabular" />
        </Field>
        <Field label="Description">
          <Input list="tx-history" value={description} maxLength={200} onChange={(e) => onDescription(e.target.value)} placeholder={type === "expense" ? "What was it for?" : "Where did it come from?"} required />
          <datalist id="tx-history">
            {history.filter((h) => h.type === type).slice(0, 50).map((h) => <option key={h.description} value={h.description} />)}
          </datalist>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            <CategorySelect value={categoryId} onChange={setCategoryId} newName={newCat} onNewName={setNewCat} categories={categories} type={type} />
          </Field>
          <Field label="Date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            <div className="mt-1.5 flex gap-1.5">
              {[{ l: "Today", d: todayISO() }, { l: "Yesterday", d: format(subDays(new Date(), 1), "yyyy-MM-dd") }].map((o) => (
                <button key={o.l} type="button" onClick={() => setDate(o.d)} className={`rounded-lg px-2 py-0.5 text-xs ${date === o.d ? "bg-accent/15 text-accent" : "bg-surface-2 text-muted hover:text-text"}`}>{o.l}</button>
              ))}
            </div>
          </Field>
        </div>
        <Field label="Payment method (optional)">
          <Input list="payment-methods" value={payment} maxLength={50} onChange={(e) => setPayment(e.target.value)} placeholder="e.g. Debit card" />
          <datalist id="payment-methods">
            {PAYMENT_METHODS.map((p) => <option key={p} value={p} />)}
          </datalist>
        </Field>
        <Field label="Notes (optional)">
          <Textarea value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <Field label="Receipt photo (optional)" hint="Photo or PDF, up to 5 MB. Stored privately; only you can see it.">
          {file ? (
            <div className="flex items-center gap-2 text-sm">
              <Paperclip className="size-4 text-accent" /><span className="min-w-0 flex-1 truncate">{file.name}</span>
              <button type="button" onClick={() => setFile(null)} className="rounded-lg p-1 text-muted hover:text-expense" aria-label="Remove selected file"><X className="size-4" /></button>
            </div>
          ) : existingReceipt ? (
            <div className="flex items-center gap-3 text-sm">
              <button type="button" className="flex items-center gap-1 text-accent underline" onClick={() => openReceipt(supabase, existingReceipt).catch((e) => setError(errorMessage(e)))}><Paperclip className="size-4" /> View receipt</button>
              <label className="cursor-pointer text-muted hover:text-text">Replace<input type="file" accept={RECEIPT_ACCEPT} className="sr-only" onChange={(e) => pick(e.target.files?.[0])} /></label>
              <button type="button" className="text-muted hover:text-expense" onClick={() => setDropReceipt(true)}>Remove</button>
            </div>
          ) : (
            <input type="file" accept={RECEIPT_ACCEPT} onChange={(e) => pick(e.target.files?.[0])} className="block w-full text-sm text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-surface-2 file:px-3 file:py-2 file:text-sm file:font-medium file:text-text" />
          )}
        </Field>
        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  );
}
