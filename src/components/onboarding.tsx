"use client";
import { useState } from "react";
import { addMonths, format } from "date-fns";
import { CalendarDays, Home as HomeIcon, Target } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { dueInMonth } from "@/lib/due-dates";
import { errorMessage } from "@/lib/data";
import { useApp } from "./app-context";
import { useToast } from "./toast";
import { Button, Card, Input } from "./ui";

const money = (s: string) => (/^\d{1,12}(\.\d{1,2})?$/.test(s.replace(/,/g, "").trim()) ? Number(s.replace(/,/g, "")) : null);
const day = (s: string) => (/^\d{1,2}$/.test(s.trim()) && Number(s) >= 1 && Number(s) <= 31 ? Number(s) : null);

/** Two-minute setup for a new user: payday, biggest bill, one goal. Everything is optional. */
export function Onboarding() {
  const { userId, settings, setSettings, notifyChange, categories } = useApp();
  const toast = useToast();
  const [f, setF] = useState({ payday: "", pay: "", bill: "Rent", billAmount: "", billDay: "", goal: "", goalAmount: "", goalDate: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function finish(skip = false) {
    setErr("");
    const payday = day(f.payday), pay = money(f.pay), billAmount = money(f.billAmount), billDay = day(f.billDay), goalAmount = money(f.goalAmount);
    if (!skip) {
      if (f.payday && !payday) return setErr("Payday must be a day of the month, 1 to 31.");
      if (f.pay && pay === null) return setErr("Monthly pay must be a number.");
      if (f.billAmount && (billAmount === null || !billDay)) return setErr("For the bill, enter the amount and the day it's due (1 to 31).");
      if (f.goalAmount && (goalAmount === null || !f.goal.trim())) return setErr("For the goal, enter a name and an amount.");
    }
    setBusy(true);
    const supabase = createClient();
    try {
      const patch = { onboarded_at: new Date().toISOString(), ...(skip ? {} : { payday_day: payday, monthly_income: pay }) };
      const { error } = await supabase.from("user_settings").update(patch).eq("user_id", userId);
      if (error) throw error;
      if (!skip && billAmount && billDay) {
        const today = new Date();
        let due = dueInMonth(billDay, today);
        if (format(due, "yyyy-MM-dd") < format(today, "yyyy-MM-dd")) due = dueInMonth(billDay, addMonths(today, 1));
        const name = f.bill.trim() || "Main bill";
        const cat = categories.find((c) => c.kind !== "income" && c.name.toLowerCase() === name.toLowerCase());
        const d = format(due, "yyyy-MM-dd");
        const { error: e2 } = await supabase.from("recurring_transactions").insert({ user_id: userId, type: "expense", amount: billAmount, category_id: cat?.id ?? null, description: name.slice(0, 200), frequency: "monthly", start_date: d, next_due_date: d, is_active: true, payment_method: null, notes: null });
        if (e2) throw e2;
      }
      if (!skip && goalAmount && f.goal.trim()) {
        const { error: e3 } = await supabase.from("savings_goals").insert({ user_id: userId, name: f.goal.trim().slice(0, 80), target_amount: goalAmount, current_amount: 0, target_date: f.goalDate || null, description: null });
        if (e3) throw e3;
      }
      setSettings({ ...settings, ...patch });
      notifyChange();
      if (!skip) toast("All set. Add your first expense below.");
    } catch (e) {
      setErr(errorMessage(e));
    }
    setBusy(false);
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">Welcome! Three quick questions</h2>
      <p className="mt-1 text-sm text-muted">About two minutes. Skip anything you don&apos;t know; you can change it later.</p>
      <div className="mt-5 space-y-5">
        <section>
          <p className="flex items-center gap-2 text-sm font-medium"><CalendarDays className="size-4 text-accent" /> 1. When do you get paid?</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="text-xs text-muted">Day of the month<Input inputMode="numeric" value={f.payday} onChange={set("payday")} placeholder="e.g. 1" /></label>
            <label className="text-xs text-muted">Usual monthly pay<Input inputMode="decimal" value={f.pay} onChange={set("pay")} placeholder="e.g. 50000" /></label>
          </div>
        </section>
        <section>
          <p className="flex items-center gap-2 text-sm font-medium"><HomeIcon className="size-4 text-accent" /> 2. Your biggest monthly bill</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <label className="text-xs text-muted">What<Input value={f.bill} onChange={set("bill")} maxLength={60} placeholder="Rent" /></label>
            <label className="text-xs text-muted">Amount<Input inputMode="decimal" value={f.billAmount} onChange={set("billAmount")} placeholder="15000" /></label>
            <label className="text-xs text-muted">Due day<Input inputMode="numeric" value={f.billDay} onChange={set("billDay")} placeholder="5" /></label>
          </div>
        </section>
        <section>
          <p className="flex items-center gap-2 text-sm font-medium"><Target className="size-4 text-accent" /> 3. One thing you&apos;re saving for</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <label className="text-xs text-muted">Goal<Input value={f.goal} onChange={set("goal")} maxLength={80} placeholder="Emergency fund" /></label>
            <label className="text-xs text-muted">Amount<Input inputMode="decimal" value={f.goalAmount} onChange={set("goalAmount")} placeholder="100000" /></label>
            <label className="text-xs text-muted">By (optional)<Input type="date" value={f.goalDate} onChange={set("goalDate")} /></label>
          </div>
        </section>
      </div>
      {err && <p className="mt-3 text-sm text-expense">{err}</p>}
      <div className="mt-5 flex gap-2">
        <Button onClick={() => finish(false)} loading={busy}>Save and start</Button>
        <Button variant="ghost" onClick={() => finish(true)} disabled={busy}>Skip for now</Button>
      </div>
    </Card>
  );
}
