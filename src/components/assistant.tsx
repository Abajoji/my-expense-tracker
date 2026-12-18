"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Mic, MicOff, Send, Sparkles, X } from "lucide-react";
import { DraftsCard } from "./assistant-drafts";
import { SUGGESTED_QUESTIONS, type AssistantAction, type AssistantAnswer } from "@/lib/assistant-shared";
import { todayISO } from "@/lib/periods";
import { createClient } from "@/lib/supabase/client";
import { budgetSchema, goalSchema, firstError } from "@/lib/validation";
import { errorMessage } from "@/lib/data";
import { formatMoney, formatDate } from "@/lib/format";
import { useApp } from "./app-context";
import { cx } from "./ui";

type ActionState = "pending" | "saving" | "done" | "dismissed";
type Msg = {
  role: "user" | "bot";
  text: string;
  rows?: AssistantAnswer["rows"];
  suggestions?: string[];
  action?: AssistantAction;
  actionState?: ActionState;
  source?: AssistantAnswer["source"];
  history?: boolean; // false = UI-only message, not sent back as conversation
};

export function AssistantButton() {
  const { userId, settings, notifyChange } = useApp();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([
    { role: "bot", history: false, text: "Hi, I'm your finance assistant. Tell me what you spent (\"spent 450 on Swiggy and 200 petrol\") and I'll fill it in for you to check and save. Or ask about spending, budgets, goals, debts or any money target. I only use the data you've entered.", suggestions: SUGGESTED_QUESTIONS.slice(0, 4) },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const [listening, setListening] = useState(false);
  const recRef = useRef<{ stop: () => void } | null>(null);
  const [micOk, setMicOk] = useState(false);
  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    const ok = Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
    if (ok) queueMicrotask(() => setMicOk(true));
  }, []);

  /** Speech to text in the browser (no server, no key). Stops on its own after a pause. */
  function toggleMic() {
    if (listening) { recRef.current?.stop(); return; }
    type Rec = { lang: string; interimResults: boolean; maxAlternatives: number; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void };
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      rec.lang = navigator.language?.startsWith("en") ? "en-IN" : navigator.language || "en-IN";
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => setInput(Array.from(e.results).map((r) => r[0]?.transcript ?? "").join(" ").slice(0, 500));
      rec.onend = () => { setListening(false); recRef.current = null; };
      rec.onerror = () => { setListening(false); recRef.current = null; };
      recRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  }

  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView, which React would treat as a cleanup function.
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, open]);

  async function ask(q: string) {
    const question = q.trim();
    if (!question || busy) return;
    setInput("");
    const history = msgs.filter((m) => m.history !== false).slice(-10).map((m) => ({ role: m.role, text: m.text.slice(0, 4000) }));
    setMsgs((m) => [...m, { role: "user", text: question }]);
    setBusy(true);
    try {
      const res = await fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, history, today: todayISO() }) });
      const data = (await res.json().catch(() => ({}))) as Partial<AssistantAnswer> & { error?: string };
      setMsgs((m) => [...m, res.ok && typeof data.text === "string"
        ? { role: "bot", text: data.text, rows: data.rows, suggestions: data.suggestions, action: data.action, actionState: data.action ? "pending" : undefined, source: data.source }
        : { role: "bot", history: false, text: data.error ?? "Something went wrong." }]);
    } catch {
      setMsgs((m) => [...m, { role: "bot", text: "I couldn't reach the server. Check your connection and try again." }]);
    }
    setBusy(false);
  }

  const money = (n: number) => formatMoney(n, settings?.currency ?? "USD");
  const setState = (i: number, actionState: ActionState) => setMsgs((m) => m.map((x, j) => (j === i ? { ...x, actionState } : x)));

  /** Runs only when the user taps the button. Writes with the user's own session, so RLS applies. */
  async function confirm(i: number, a: Exclude<AssistantAction, { type: "add_transactions" }>) {
    if (!userId) return;
    setState(i, "saving");
    const supabase = createClient();
    let error: string | null = null;
    try {
      if (a.type === "create_goal") {
        const parsed = goalSchema.safeParse({ name: a.name, target_amount: a.target_amount.toFixed(2), current_amount: "0", target_date: a.target_date ?? "", description: "Created from the assistant" });
        if (!parsed.success) error = firstError(parsed.error);
        else { const r = await supabase.from("savings_goals").insert({ ...parsed.data, user_id: userId }); if (r.error) error = errorMessage(r.error); }
      } else {
        const parsed = budgetSchema.safeParse({ category_id: a.category_id, amount: a.amount.toFixed(2) });
        if (!parsed.success) error = firstError(parsed.error);
        else {
          const q = supabase.from("budgets").select("id").eq("user_id", userId);
          const found = await (a.category_id ? q.eq("category_id", a.category_id) : q.is("category_id", null)).maybeSingle();
          if (found.error) error = errorMessage(found.error);
          else {
            const r = found.data
              ? await supabase.from("budgets").update({ amount: parsed.data.amount }).eq("id", found.data.id)
              : await supabase.from("budgets").insert({ ...parsed.data, user_id: userId });
            if (r.error) error = errorMessage(r.error);
          }
        }
      }
    } catch (e) {
      error = errorMessage(e);
    }
    if (error) {
      setState(i, "pending");
      setMsgs((m) => [...m, { role: "bot", history: false, text: `I couldn't save that: ${error}` }]);
      return;
    }
    setState(i, "done");
    notifyChange();
    setMsgs((m) => [...m, { role: "bot", text: a.type === "create_goal" ? `Done. I added the goal "${a.name}". You can track it on the Goals page.` : `Done. The ${a.category_name} budget is now ${money(a.amount)} a month.` }]);
  }

  return (
    <>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Close assistant" : "Ask the assistant"}
        className="fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-6 z-40 grid size-12 place-items-center rounded-full border border-accent/50 bg-surface text-accent shadow-[0_0_24px_-4px_var(--accent)] backdrop-blur-xl transition active:scale-95"
      >
        {open ? <X className="size-5" /> : <Sparkles className="size-5 hud-pulse" />}
      </button>
      {open && (
        <div className="fixed inset-x-3 bottom-[calc(9.5rem+env(safe-area-inset-bottom))] lg:inset-x-auto lg:right-6 lg:bottom-20 z-40 flex max-h-[min(70dvh,560px)] w-auto lg:w-[400px] flex-col overflow-hidden rounded-2xl border border-accent/30 bg-surface dark:bg-[#041018]/95 shadow-2xl dark:shadow-[0_0_60px_-12px_rgba(34,211,238,0.55)] backdrop-blur-xl">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <Sparkles className="size-4 text-accent" />
            <span className="hud-label font-semibold text-accent">Assistant</span>
            <span className="ml-auto text-[11px] text-muted">Answers from your data only</span>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm">
            {msgs.map((m, i) => (
              <div key={i} className={cx("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <div className={cx("max-w-[88%] rounded-2xl px-3 py-2", m.role === "user" ? "bg-accent text-accent-fg" : "bg-surface-2 border border-border")}>
                  <p className="whitespace-pre-line">{m.text}</p>
                  {m.rows && m.rows.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {m.rows.map((r, j) => (
                        <li key={j} className="flex items-start gap-2 text-xs">
                          {r.color && <span className="mt-1 size-2 shrink-0 rounded-full" style={{ background: r.color }} />}
                          <span className="flex-1">{r.label}</span>
                          <span className="tabular text-right text-muted">{r.value}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {m.action?.type === "add_transactions" && (
                    <DraftsCard items={m.action.items} onDone={(_, summary) => setMsgs((ms) => [...ms, { role: "bot", text: summary, history: false }])} />
                  )}
                  {m.action && m.action.type !== "add_transactions" && m.actionState && (
                    <div className="mt-2 rounded-xl border border-accent/40 bg-accent/5 p-2.5 text-xs">
                      <p className="font-medium text-accent">{m.action.type === "create_goal" ? "New savings goal" : "Monthly budget"}</p>
                      <p className="mt-0.5">
                        {m.action.type === "create_goal"
                          ? <>{m.action.name}: {money(m.action.target_amount)}{m.action.target_date ? ` by ${formatDate(m.action.target_date, "MMM yyyy")}` : ""}</>
                          : <>{m.action.category_name}: {money(m.action.amount)} a month</>}
                      </p>
                      {m.actionState === "done" ? (
                        <p className="mt-2 flex items-center gap-1 text-income"><Check className="size-3.5" /> Saved</p>
                      ) : m.actionState === "dismissed" ? (
                        <p className="mt-2 text-muted">Not saved</p>
                      ) : (
                        <div className="mt-2 flex gap-2">
                          <button disabled={m.actionState === "saving"} onClick={() => m.action && m.action.type !== "add_transactions" && confirm(i, m.action)} className="rounded-lg bg-accent px-3 py-1.5 font-medium text-accent-fg disabled:opacity-50">
                            {m.actionState === "saving" ? "Saving…" : m.action.type === "create_goal" ? "Create goal" : "Set budget"}
                          </button>
                          <button disabled={m.actionState === "saving"} onClick={() => setState(i, "dismissed")} className="rounded-lg border border-border px-3 py-1.5 text-muted">No thanks</button>
                        </div>
                      )}
                    </div>
                  )}
                  {m.source === "ai" && <p className="mt-1.5 text-[10px] uppercase tracking-wider text-muted">AI · from your data</p>}
                  {m.suggestions && m.suggestions.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {m.suggestions.map((s) => (
                        <button key={s} onClick={() => ask(s)} className="rounded-full border border-accent/40 px-2.5 py-1 text-[11px] text-accent hover:bg-accent/10">{s}</button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && <div className="text-xs text-muted hud-pulse">Analysing…</div>}
            <div ref={endRef} />
          </div>
          <form onSubmit={(e) => { e.preventDefault(); ask(input); }} className="flex items-center gap-2 border-t border-border p-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={500}
              placeholder={listening ? "Listening… say e.g. spent 450 on Swiggy" : "Ask, or log: spent 450 on Swiggy and 200 petrol"}
              className="h-10 flex-1 rounded-xl border border-border bg-transparent px-3 text-sm outline-none focus:border-accent"
              aria-label="Ask a question"
            />
            {micOk && (
              <button type="button" onClick={toggleMic} className={cx("grid size-10 place-items-center rounded-xl border", listening ? "border-expense text-expense hud-pulse" : "border-border text-muted hover:text-text")} aria-label={listening ? "Stop listening" : "Speak"}>
                {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
              </button>
            )}
            <button type="submit" disabled={busy || !input.trim()} className="grid size-10 place-items-center rounded-xl bg-accent text-accent-fg disabled:opacity-40" aria-label="Send">
              <Send className="size-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
