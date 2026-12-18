"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { BellRing, CalendarClock, Check, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { nextDue, dueLabel, type DueInfo } from "@/lib/due-dates";
import { enablePush, pushState, type PushState } from "@/lib/push-client";
import { todayISO } from "@/lib/periods";
import type { Debt } from "@/lib/types";
import { useApp } from "./app-context";
import { useToast } from "./toast";
import { cx } from "./ui";

const HIDE_PROMPT = "due-alerts-prompt-hidden";

/** Banner at the top of every page: EMIs / cards / loans due soon, today or overdue, plus a one-tap "turn on phone alerts". */
export function DueAlerts() {
  const { userId, version, money, notifyChange } = useApp();
  const toast = useToast();
  const [items, setItems] = useState<{ debt: Debt; info: DueInfo }[]>([]);
  const [hasDueDays, setHasDueDays] = useState(false);
  const [push, setPush] = useState<PushState>("unsupported");
  const [promptHidden, setPromptHidden] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    createClient().from("debts").select("*").not("due_day", "is", null).then(({ data, error }) => {
      if (cancelled || error) return;
      const debts = (data ?? []).map((d) => ({ ...d, balance: Number(d.balance), min_payment: Number(d.min_payment) })) as Debt[];
      setHasDueDays(debts.length > 0);
      setItems(debts.map((debt) => ({ debt, info: nextDue(debt) })).filter((x): x is { debt: Debt; info: DueInfo } => !!x.info && x.info.status !== "later").sort((a, b) => a.info.daysLeft - b.info.daysLeft));
    });
    return () => { cancelled = true; };
  }, [version]);

  useEffect(() => {
    pushState().then((state) => {
      setPush(state);
      let hidden = false;
      try { hidden = localStorage.getItem(HIDE_PROMPT) === "1"; } catch { /* private mode */ }
      setPromptHidden(hidden);
    }).catch(() => {});
  }, []);

  async function markPaid(d: Debt) {
    setBusy(d.id);
    const { error } = await createClient().from("debts").update({ last_paid_on: todayISO() }).eq("id", d.id);
    setBusy(null);
    if (error) return toast("Couldn't mark it paid. Try again.", "error");
    toast(`${d.name} marked paid for this month`);
    notifyChange();
  }

  async function turnOn() {
    if (!userId) return;
    setBusy("push");
    const err = await enablePush(userId);
    setBusy(null);
    if (err) return toast(err, "error");
    setPush("on");
    toast("Alerts are on for this device");
  }

  function hidePrompt() {
    setPromptHidden(true);
    try { localStorage.setItem(HIDE_PROMPT, "1"); } catch { /* private mode */ }
  }

  const showPrompt = hasDueDays && push === "off" && !promptHidden;
  if (!items.length && !showPrompt) return null;

  return (
    <div className="mb-4 space-y-2">
      {items.map(({ debt, info }) => (
        <div key={debt.id} role="alert" className={cx("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-3 py-2 text-sm",
          info.status === "overdue" ? "border-expense/40 bg-expense/10 text-expense" : info.status === "today" ? "border-warn/40 bg-warn/10 text-warn" : "border-accent/30 bg-accent/5 text-accent")}>
          <CalendarClock className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <b>{debt.name}</b> is {dueLabel(info)}{info.amount > 0 && <> · {money(info.amount)}</>}
          </span>
          <button onClick={() => markPaid(debt)} disabled={busy === debt.id} className="flex items-center gap-1 rounded-lg border border-current/40 px-2.5 py-1 text-xs font-medium hover:bg-current/10 disabled:opacity-50">
            <Check className="size-3.5" /> {busy === debt.id ? "Saving…" : "Mark paid"}
          </button>
        </div>
      ))}
      {showPrompt && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-accent/30 bg-accent/5 px-3 py-2 text-sm text-accent">
          <BellRing className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">Get a phone alert on your EMI due days.</span>
          <button onClick={turnOn} disabled={busy === "push"} className="rounded-lg bg-accent px-2.5 py-1 text-xs font-medium text-accent-fg disabled:opacity-50">{busy === "push" ? "Turning on…" : "Turn on alerts"}</button>
          <Link href="/payoff" className="text-xs underline">Settings</Link>
          <button onClick={hidePrompt} aria-label="Hide" className="text-muted hover:text-text"><X className="size-4" /></button>
        </div>
      )}
    </div>
  );
}
