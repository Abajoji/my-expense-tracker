"use client";
import { useRef, useState } from "react";
import { Camera, Mic, MicOff, Plus } from "lucide-react";
import { parseSpends, guessCategory, merchantMemory, type DraftTx } from "@/lib/quick-add";
import { parseReceiptText } from "@/lib/receipt-ocr";
import { receiptProblem } from "@/lib/receipts";
import { todayISO } from "@/lib/periods";
import { useSpeech } from "@/lib/use-speech";
import type { Transaction } from "@/lib/types";
import { useApp } from "./app-context";
import { DraftsCard } from "./assistant-drafts";
import { Card, cx } from "./ui";

/** The big "type what you spent" box on Home. Also takes voice and receipt photos. Saves only on tap. */
export function QuickAddBox({ history }: { history: Transaction[] }) {
  const { categories, openAdd } = useApp();
  const [text, setText] = useState("");
  const [drafts, setDrafts] = useState<{ key: number; items: DraftTx[]; receipt: File | null } | null>(null);
  const [note, setNote] = useState("");
  const [scanning, setScanning] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const speech = useSpeech(setText);

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    const items = parseSpends(text, categories, history);
    if (!items.length) { setNote("I couldn't find an amount. Try \"lunch 120\" or \"auto 40 and chai 20\"."); return; }
    setNote("");
    setDrafts({ key: Date.now(), items, receipt: null });
  }

  async function scan(file: File) {
    const problem = receiptProblem(file);
    if (problem || !file.type.startsWith("image/")) { setNote(problem ?? "Scan works with photos (JPG, PNG, WebP)."); return; }
    setScanning(true);
    setNote("Reading the receipt on your phone… this can take a few seconds the first time.");
    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng");
      const { data } = await worker.recognize(file);
      await worker.terminate();
      const r = parseReceiptText(data.text ?? "");
      const description = r.merchant ?? "Receipt";
      const item: DraftTx = { type: "expense", amount: r.total ?? 0, description, ...guessCategory(description, "expense", categories, merchantMemory(history)), transaction_date: r.date ?? todayISO(), payment_method: null };
      setDrafts({ key: Date.now(), items: [item], receipt: file });
      setNote(r.total === null ? "I couldn't read the total. Please type the amount, then Save." : "Check what I read, fix anything, then Save. The photo is attached to the entry.");
    } catch {
      setNote("Couldn't read that photo. Try a clearer, straight photo in good light, or type it instead.");
    }
    setScanning(false);
  }

  return (
    <Card className="p-4">
      <form onSubmit={submit} className="flex items-center gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          placeholder={speech.listening ? "Listening…" : "What did you spend? e.g. lunch 120, auto 40"}
          aria-label="Quick add"
          className="h-12 min-w-0 flex-1 rounded-xl border border-border bg-transparent px-3 text-base outline-none focus:border-accent"
        />
        {speech.supported && (
          <button type="button" onClick={speech.toggle} aria-label={speech.listening ? "Stop listening" : "Speak"} className={cx("grid size-12 place-items-center rounded-xl border", speech.listening ? "border-expense text-expense hud-pulse" : "border-border text-muted hover:text-text")}>
            {speech.listening ? <MicOff className="size-5" /> : <Mic className="size-5" />}
          </button>
        )}
        <button type="button" onClick={() => fileRef.current?.click()} disabled={scanning} aria-label="Scan a receipt" className="grid size-12 place-items-center rounded-xl border border-border text-muted hover:text-text disabled:opacity-50">
          <Camera className={cx("size-5", scanning && "hud-pulse")} />
        </button>
        <button type="submit" disabled={!text.trim()} aria-label="Add" className="grid size-12 place-items-center rounded-xl bg-accent text-accent-fg disabled:opacity-40">
          <Plus className="size-5" />
        </button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) scan(f); }} />
      </form>
      {note && <p className="mt-2 text-xs text-muted">{note}</p>}
      {!drafts && !note && <p className="mt-2 text-xs text-muted">Type, speak or snap a receipt. Several at once works too: &quot;milk 60, petrol 500 by UPI&quot;. <button onClick={() => openAdd("expense")} className="text-accent">Full form</button></p>}
      {drafts && (
        <DraftsCard
          key={drafts.key}
          items={drafts.items}
          receipt={drafts.receipt}
          onDone={(_, summary) => { setText(""); setNote(summary); setTimeout(() => setDrafts(null), 1500); }}
        />
      )}
    </Card>
  );
}
