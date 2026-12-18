"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { addDays, addMonths, format, parseISO, subMonths } from "date-fns";
import { Briefcase, Repeat, Scale } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Alert, Button, Card, CardHeader, Input, PageHeader, Progress, Segmented, Spinner } from "@/components/ui";
import { SafeToSpendCard } from "@/components/safe-to-spend";
import { useData } from "@/lib/use-data";
import { createClient } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/data";
import { savingsTrend } from "@/lib/forecast";
import { findSubscriptions, paydaySplit, safeToSpend, scheduleFromSettings, sideIncome, type FoundSubscription } from "@/lib/money-plan";
import type { Frequency } from "@/lib/types";

const FREQ: Record<FoundSubscription["every"], Frequency> = { week: "weekly", month: "monthly", quarter: "quarterly", year: "annually" };
const EVERY_LABEL: Record<FoundSubscription["every"], string> = { week: "every week", month: "every month", quarter: "every 3 months", year: "every year" };

export default function PlanPage() {
  const { money, settings, setSettings, userId, categories, notifyChange, date } = useApp();
  const toast = useToast();
  const { transactions, recurring, debts, loading, error } = useData(["transactions", "recurring", "debts"]);
  const [which, setWhich] = useState<"last" | "this">("last");
  const [pcts, setPcts] = useState({ needs: String(settings.split_needs ?? 50), wants: String(settings.split_wants ?? 30), savings: String(settings.split_savings ?? 20) });
  const [saving, setSaving] = useState(false);
  const [tracking, setTracking] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);

  const today = useMemo(() => new Date(), []);
  const trend = useMemo(() => savingsTrend(transactions, categories, today), [transactions, categories, today]);
  const savedPcts = { needs: settings.split_needs ?? 50, wants: settings.split_wants ?? 30, savings: settings.split_savings ?? 20 };
  const pay = useMemo(() => scheduleFromSettings({ pay_frequency: settings.pay_frequency, payday_day: settings.payday_day, payday_day2: settings.payday_day2, pay_weekday: settings.pay_weekday, pay_anchor: settings.pay_anchor }), [settings.pay_frequency, settings.payday_day, settings.payday_day2, settings.pay_weekday, settings.pay_anchor]);
  const safe = useMemo(() => safeToSpend({ transactions, recurring, debts, avgIncome: trend.current?.avgIncome ?? null, savingsPct: savedPcts.savings, pay, monthlyIncome: settings.monthly_income != null ? Number(settings.monthly_income) : null }, today), [transactions, recurring, debts, trend, savedPcts.savings, pay, settings.monthly_income, today]);
  const split = useMemo(() => paydaySplit(transactions, categories, which === "last" ? subMonths(today, 1) : today, savedPcts, which === "this" ? Math.max(safe?.expectedIncome ?? 0, 0) || null : null), [transactions, categories, which, today, savedPcts.needs, savedPcts.wants, savedPcts.savings, safe]); // eslint-disable-line react-hooks/exhaustive-deps
  const subs = useMemo(() => findSubscriptions(transactions, recurring, today).filter((s) => !hidden.includes(s.key)), [transactions, recurring, today, hidden]);
  const side = useMemo(() => sideIncome(transactions, categories, today), [transactions, categories, today]);

  const n = { needs: Number(pcts.needs), wants: Number(pcts.wants), savings: Number(pcts.savings) };
  const valid = [n.needs, n.wants, n.savings].every((x) => Number.isInteger(x) && x >= 0 && x <= 100) && n.needs + n.wants + n.savings === 100;
  const changed = valid && (n.needs !== savedPcts.needs || n.wants !== savedPcts.wants || n.savings !== savedPcts.savings);

  async function saveSplit() {
    if (!valid) return;
    setSaving(true);
    const { error } = await createClient().from("user_settings").update({ split_needs: n.needs, split_wants: n.wants, split_savings: n.savings }).eq("user_id", userId);
    setSaving(false);
    if (error) return toast(errorMessage(error), "error");
    setSettings({ ...settings, split_needs: n.needs, split_wants: n.wants, split_savings: n.savings });
    toast("Plan saved");
  }

  async function track(s: FoundSubscription) {
    setTracking(s.key);
    const last = parseISO(s.lastDate);
    let next = s.every === "week" ? addDays(last, 7) : s.every === "month" ? addMonths(last, 1) : s.every === "quarter" ? addMonths(last, 3) : addMonths(last, 12);
    while (next < today && s.every === "week") next = addDays(next, 7);
    const { error } = await createClient().from("recurring_transactions").insert({
      user_id: userId, type: "expense", amount: s.amount, category_id: s.categoryId, description: s.name.slice(0, 200), frequency: FREQ[s.every],
      start_date: s.lastDate, next_due_date: format(next, "yyyy-MM-dd"), last_recorded_date: s.lastDate, is_active: true, payment_method: null, notes: "Found by the subscription finder",
    });
    setTracking(null);
    if (error) return toast(errorMessage(error), "error");
    toast(`${s.name} added to your bills. You'll be reminded when it's due.`);
    notifyChange();
  }

  if (loading) return <div className="flex justify-center py-24"><Spinner /></div>;

  return (
    <>
      <PageHeader title="Money plan" subtitle="Your day-to-day plan, worked out from what you've entered." />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <div className="space-y-6">
        <SafeToSpendCard s={safe} />

        <Card>
          <CardHeader title="Payday split" subtitle="A simple rule for every salary: needs, wants and savings" action={<Segmented value={which} onChange={setWhich} options={[{ value: "last", label: "Last month" }, { value: "this", label: "This month" }]} />} />
          <div className="space-y-4 p-5 pt-3">
            {split.income <= 0 ? (
              <p className="text-sm text-muted">No income recorded for {split.month}. Add your salary or other income to see the split.</p>
            ) : (
              split.rows.map((r) => {
                const over = r.key === "savings" ? r.actual < r.plan : r.actual > r.plan;
                return (
                  <div key={r.key}>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                      <span className="font-medium">{r.label}</span>
                      <span className="tabular text-xs text-muted">
                        <b className={over ? (r.key === "savings" ? "text-warn" : "text-expense") : "text-income"}>{money(r.actual)}</b> of {money(r.plan)} planned ({r.pct}%)
                      </span>
                    </div>
                    <Progress className="mt-1.5" value={r.plan > 0 ? Math.max(0, Math.min(100, (r.actual / r.plan) * 100)) : 0} tone={over ? (r.key === "savings" ? "warn" : "expense") : "income"} />
                  </div>
                );
              })
            )}
            <div className="rounded-xl border border-border p-3">
              <p className="text-xs text-muted">Your split (must add up to 100%). 50 / 30 / 20 is a common start; if you have big EMIs, needs may be higher for a while.</p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(["needs", "wants", "savings"] as const).map((k) => (
                  <label key={k} className="text-xs">
                    <span className="capitalize text-muted">{k} %</span>
                    <Input inputMode="numeric" value={pcts[k]} onChange={(e) => setPcts({ ...pcts, [k]: e.target.value.replace(/\D/g, "").slice(0, 3) })} />
                  </label>
                ))}
              </div>
              {!valid && <p className="mt-2 text-xs text-expense">The three numbers must add up to 100 (now {n.needs + n.wants + n.savings || 0}).</p>}
              {changed && <Button className="mt-2" size="sm" loading={saving} onClick={saveSplit}>Save my split</Button>}
            </div>
            {split.needCategories.length > 0 && <p className="text-[11px] text-muted">Counted as needs: {split.needCategories.join(", ")}. Everything else counts as wants.</p>}
          </div>
        </Card>

        <Card>
          <CardHeader title="Subscriptions & repeat charges" subtitle="Charges that repeat in your history but aren't set up as bills yet" />
          <div className="px-5 pb-5">
            {subs.length === 0 ? (
              <p className="text-sm text-muted">Nothing found. When the same charge shows up every week, month or year, it&apos;ll appear here so you can decide whether you still need it.</p>
            ) : (
              <>
                <p className="mb-2 text-sm">These cost you about <b>{money(subs.reduce((s, x) => s + x.yearly, 0))}</b> a year. Cancel what you don&apos;t use; track the rest as bills to get reminders.</p>
                <ul className="divide-y divide-border">
                  {subs.map((s) => (
                    <li key={s.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                      <Repeat className="size-4 shrink-0 text-muted" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{s.name}</div>
                        <div className="text-xs text-muted">{money(s.amount)} {EVERY_LABEL[s.every]} · {money(s.yearly)} a year · last on {date(s.lastDate)}</div>
                      </div>
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="secondary" loading={tracking === s.key} onClick={() => track(s)}>Track as bill</Button>
                        <Button size="sm" variant="ghost" onClick={() => setHidden([...hidden, s.key])}>Hide</Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Side income" subtitle="Money that comes in besides your main income, last 6 months" />
          <div className="px-5 pb-5">
            {!side ? (
              <p className="text-sm text-muted">No income recorded yet.</p>
            ) : side.sources.length === 0 ? (
              <p className="text-sm text-muted">All your income is in <b>{side.main}</b>. To track freelance work, rent received, interest or a small business, add that income with its own category (e.g. &quot;Freelance&quot;) and it will show here.</p>
            ) : (
              <>
                <p className="text-sm">Side income brought in <b className="text-income">{money(side.sideTotal)}</b> in 6 months ({side.sharePct}% of all income). This month so far: <b>{money(side.thisMonth)}</b>.</p>
                <div className="mt-3 flex h-24 items-end gap-2">
                  {(() => {
                    const max = Math.max(1, ...side.series.map((x) => x.side));
                    return side.series.map((x) => (
                      <div key={x.month} className="flex flex-1 flex-col items-center gap-1" title={`${x.month}: ${money(x.side)}`}>
                        <div className="w-full max-w-10 rounded-t-md bg-income/70" style={{ height: `${Math.max(2, (x.side / max) * 72)}px` }} />
                        <span className="text-[10px] text-muted">{x.month}</span>
                      </div>
                    ));
                  })()}
                </div>
                <ul className="mt-3 space-y-1 text-xs">
                  {side.sources.slice(0, 5).map((s) => <li key={s.name} className="flex justify-between"><span className="flex items-center gap-1.5"><Briefcase className="size-3.5 text-muted" />{s.name}</span><span className="tabular">{money(s.total)}</span></li>)}
                </ul>
              </>
            )}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-start gap-3">
            <Scale className="mt-0.5 size-5 shrink-0 text-accent" />
            <div className="text-sm">
              <p className="font-medium">Ready to grow what you save?</p>
              <p className="mt-1 text-muted">See an emergency-fund target, which debts to clear first, and a simple SIP / gold / FD mix with projections.</p>
              <Link href="/grow" className="mt-2 inline-block rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg">Open Grow money</Link>
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
