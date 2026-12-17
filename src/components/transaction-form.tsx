"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { transactionSchema, firstError } from "@/lib/validation";
import type { Transaction, TxType } from "@/lib/types";
import { todayISO } from "@/lib/periods";
import { errorMessage } from "@/lib/data";
import { useApp } from "./app-context";
import { useToast } from "./toast";
import { Alert, Button, Field, Input, Modal, Segmented, Textarea } from "./ui";
import { CategorySelect, resolveCategory } from "./category-select";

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
  const [categoryId, setCategoryId] = useState(initial?.category_id ?? "");
  const [newCat, setNewCat] = useState("");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [date, setDate] = useState(initial?.transaction_date ?? todayISO());
  const [payment, setPayment] = useState(initial?.payment_method ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);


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
      ? supabase.from("transactions").update(parsed.data).eq("id", initial.id)
      : supabase.from("transactions").insert({ ...parsed.data, user_id: userId });
    const { error: err } = await q;
    setSaving(false);
    if (err) return setError(errorMessage(err));
    toast(initial ? "Transaction updated" : type === "income" ? "Income added" : "Expense added");
    notifyChange();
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
          <Button type="submit" form="tx-form" loading={saving}>{initial ? "Save changes" : "Add"}</Button>
        </>
      }
    >
      <form id="tx-form" onSubmit={submit} className="space-y-4" noValidate>
        <Segmented
          value={type}
          onChange={(v) => {
            setType(v);
            const c = categories.find((x) => x.id === categoryId);
            if ((c && c.kind !== "both" && c.kind !== v) || (v === "income" && categoryId.startsWith("quick:"))) setCategoryId("");
          }}
          options={[
            { value: "expense", label: "Expense" },
            { value: "income", label: "Income" },
          ]}
          className="w-full [&>button]:flex-1"
        />
        <Field label={`Amount (${settings.currency})`}>
          <Input inputMode="decimal" autoComplete="off" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} required className="text-lg font-semibold tabular" />
        </Field>
        <Field label="Description">
          <Input value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} placeholder={type === "expense" ? "What was it for?" : "Where did it come from?"} required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            <CategorySelect value={categoryId} onChange={setCategoryId} newName={newCat} onNewName={setNewCat} categories={categories} type={type} />
          </Field>
          <Field label="Date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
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
        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  );
}
