"use client";
import { useState } from "react";
import { Check, Trash2 } from "lucide-react";
import type { DraftTx } from "@/lib/quick-add";
import { createClient } from "@/lib/supabase/client";
import { transactionSchema, firstError } from "@/lib/validation";
import { errorMessage } from "@/lib/data";
import { useApp } from "./app-context";
import { removeReceipt, uploadReceipt } from "@/lib/receipts";

const NEW = "new:";

/** Editable confirm card for transactions the assistant understood. Saves only when the user taps Save. */
export function DraftsCard({ items, onDone, receipt }: { items: DraftTx[]; onDone: (saved: number, summary: string) => void; receipt?: File | null }) {
  const { userId, categories, refreshCategories, notifyChange, money } = useApp();
  const [rows, setRows] = useState(() => items.map((i) => ({ ...i, amountText: i.amount ? String(i.amount) : "", cat: i.category_id ?? (i.new_category ? NEW + i.new_category.name : "") })));
  const [state, setState] = useState<"edit" | "saving" | "saved" | "cancelled">("edit");
  const [err, setErr] = useState("");

  const update = (i: number, patch: Partial<(typeof rows)[number]>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function save() {
    if (!userId || !rows.length) return;
    setErr("");
    setState("saving");
    const supabase = createClient();
    try {
      // Create any suggested new categories first (once per name), only now that the user tapped Save.
      const created = new Map<string, string>();
      for (const r of rows) {
        if (!r.cat.startsWith(NEW) || !r.new_category) continue;
        const name = r.cat.slice(NEW.length);
        if (created.has(name)) continue;
        const existing = categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
        if (existing) { created.set(name, existing.id); continue; }
        const { data, error } = await supabase.from("categories").insert({ user_id: userId, name, kind: r.new_category.kind, color: r.new_category.color }).select("id").single();
        if (error || !data) throw error ?? new Error("Couldn't create the category");
        created.set(name, data.id);
      }
      const payload = [];
      for (const r of rows) {
        const category_id = r.cat.startsWith(NEW) ? created.get(r.cat.slice(NEW.length)) ?? null : r.cat || null;
        const parsed = transactionSchema.safeParse({ type: r.type, amount: r.amountText.replace(/,/g, "").trim(), category_id, description: r.description, transaction_date: r.transaction_date, payment_method: r.payment_method ?? "", notes: "" });
        if (!parsed.success) { setErr(`${r.description || "Entry"}: ${firstError(parsed.error)}`); setState("edit"); return; }
        payload.push({ ...parsed.data, user_id: userId });
      }
      const { data: inserted, error } = await supabase.from("transactions").insert(payload).select("id");
      if (error) throw error;
      let receiptNote = "";
      if (receipt && inserted?.length === 1) {
        try {
          const path = await uploadReceipt(supabase, userId, inserted[0].id, receipt);
          const { error: e2 } = await supabase.from("transactions").update({ receipt_path: path }).eq("id", inserted[0].id);
          if (e2) { await removeReceipt(supabase, path); throw e2; }
          receiptNote = " Receipt photo attached.";
        } catch {
          receiptNote = " (The receipt photo couldn't be attached; you can add it from Transactions.)";
        }
      }
      setState("saved");
      if (created.size) await refreshCategories();
      notifyChange();
      const total = payload.reduce((s, p) => s + p.amount, 0);
      onDone(payload.length, `Saved ${payload.length} ${payload.length === 1 ? "entry" : "entries"} (${money(total)}).${receiptNote}`);
    } catch (e) {
      setErr(errorMessage(e));
      setState("edit");
    }
  }

  if (state === "saved") return <p className="mt-2 flex items-center gap-1 text-xs text-income"><Check className="size-3.5" /> Saved</p>;
  if (state === "cancelled") return <p className="mt-2 text-xs text-muted">Not saved</p>;

  return (
    <div className="mt-2 space-y-2">
      {rows.map((r, i) => {
        const options = categories.filter((c) => c.kind === "both" || c.kind === r.type);
        return (
          <div key={i} className="rounded-xl border border-accent/40 bg-accent/5 p-2 text-xs">
            <div className="flex items-center gap-1.5">
              <button onClick={() => update(i, { type: r.type === "expense" ? "income" : "expense" })} className={`rounded-md px-1.5 py-1 font-medium ${r.type === "expense" ? "bg-expense/15 text-expense" : "bg-income/15 text-income"}`} aria-label="Switch expense or income">
                {r.type === "expense" ? "Spent" : "Got"}
              </button>
              <input value={r.amountText} onChange={(e) => update(i, { amountText: e.target.value })} inputMode="decimal" aria-label="Amount" className="h-8 w-20 rounded-md border border-border bg-transparent px-2 tabular outline-none focus:border-accent" />
              <input value={r.description} onChange={(e) => update(i, { description: e.target.value })} maxLength={200} aria-label="Description" className="h-8 min-w-0 flex-1 rounded-md border border-border bg-transparent px-2 outline-none focus:border-accent" />
              {rows.length > 1 && <button onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove entry" className="p-1 text-muted hover:text-expense"><Trash2 className="size-3.5" /></button>}
            </div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <select value={r.cat} onChange={(e) => update(i, { cat: e.target.value })} aria-label="Category" className="h-8 min-w-0 flex-1 rounded-md border border-border bg-surface px-1.5 outline-none focus:border-accent">
                <option value="">Uncategorized</option>
                {r.new_category && !options.some((c) => c.name.toLowerCase() === r.new_category!.name.toLowerCase()) && <option value={NEW + r.new_category.name}>{r.new_category.name} (new)</option>}
                {options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input type="date" value={r.transaction_date} onChange={(e) => update(i, { transaction_date: e.target.value })} aria-label="Date" className="h-8 w-[8.5rem] rounded-md border border-border bg-surface px-1.5 outline-none focus:border-accent" />
            </div>
            {r.payment_method && <p className="mt-1 text-[10px] text-muted">Paid by {r.payment_method}</p>}
          </div>
        );
      })}
      {err && <p className="text-xs text-expense">{err}</p>}
      <div className="flex gap-2">
        <button onClick={save} disabled={state === "saving" || !rows.length} className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg disabled:opacity-50">{state === "saving" ? "Saving…" : rows.length > 1 ? `Save all ${rows.length}` : "Save"}</button>
        <button onClick={() => setState("cancelled")} disabled={state === "saving"} className="rounded-lg border border-border px-3 py-1.5 text-xs text-muted">Cancel</button>
      </div>
    </div>
  );
}
