"use client";
import { useEffect, useRef, useState } from "react";
import { Send, Sparkles, X } from "lucide-react";
import { SUGGESTED_QUESTIONS, type AssistantAnswer } from "@/lib/assistant-shared";
import { todayISO } from "@/lib/periods";
import { cx } from "./ui";

type Msg = { role: "user" | "bot"; text: string; rows?: AssistantAnswer["rows"]; suggestions?: string[] };

export function AssistantButton() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([
    { role: "bot", text: "Hi, I'm your finance assistant. Ask me about your spending, budgets, goals or bills. I only use the data you've entered.", suggestions: SUGGESTED_QUESTIONS.slice(0, 4) },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView, which React would treat as a cleanup function.
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, open]);

  async function ask(q: string) {
    const question = q.trim();
    if (!question || busy) return;
    setInput("");
    setMsgs((m) => [...m, { role: "user", text: question }]);
    setBusy(true);
    try {
      const res = await fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, today: todayISO() }) });
      const data = await res.json();
      setMsgs((m) => [...m, res.ok ? { role: "bot", ...data } : { role: "bot", text: data.error ?? "Something went wrong." }]);
    } catch {
      setMsgs((m) => [...m, { role: "bot", text: "I couldn't reach the server. Check your connection and try again." }]);
    }
    setBusy(false);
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
              maxLength={300}
              placeholder="e.g. Where did I spend most last month?"
              className="h-10 flex-1 rounded-xl border border-border bg-transparent px-3 text-sm outline-none focus:border-accent"
              aria-label="Ask a question"
            />
            <button type="submit" disabled={busy || !input.trim()} className="grid size-10 place-items-center rounded-xl bg-accent text-accent-fg disabled:opacity-40" aria-label="Send">
              <Send className="size-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
