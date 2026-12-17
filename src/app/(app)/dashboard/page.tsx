"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { differenceInCalendarDays, parseISO, subMonths, startOfMonth, endOfMonth } from "date-fns";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Repeat, Wallet, PiggyBank, Target, Plus, TrendingUp, CalendarClock } from "lucide-react";
import { SavingsPaceCard } from "@/components/savings-pace";
import { savingsTrend } from "@/lib/forecast";
import { unusualSpending, upcomingBills } from "@/lib/assistant";
import { FREQUENCY_LABELS } from "@/lib/types";
import { useApp } from "@/components/app-context";
import { PeriodFilter } from "@/components/period-filter";
import { Alert, Badge, Button, Card, CardHeader, EmptyState, PageHeader, Progress, Spinner } from "@/components/ui";
import { CategoryDonut, IncomeExpenseBars, SimpleBars, TrendArea } from "@/components/charts/charts";
import { useData } from "@/lib/use-data";
import { byCategory, byDay, byMonth, byYear, totals } from "@/lib/calc";
import { iso, rangeFor, todayISO, type DateRange, type PeriodKey } from "@/lib/periods";
import { budgetStatuses } from "@/lib/budget";
import { pct } from "@/lib/format";

function Stat({ label, value, sub, icon, tone }: { label: string; value: string; sub?: React.ReactNode; icon: React.ReactNode; tone?: "income" | "expense" }) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-center justify-between text-muted">
        <span className="text-xs font-medium">{label}</span>
        <span className={tone === "income" ? "text-income" : tone === "expense" ? "text-expense" : ""}>{icon}</span>
      </div>
      <div className="mt-2 text-xl sm:text-2xl font-semibold tracking-tight tabular truncate">{value}</div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </Card>
  );
}

export default function DashboardPage() {
  const { money, categories, date, openAdd, profile } = useApp();
  const { transactions, budgets, goals, recurring, loading, error } = useData(["transactions", "budgets", "goals", "recurring"]);
  const [period, setPeriod] = useState<PeriodKey>("month");
  const [custom, setCustom] = useState<DateRange>(rangeFor("month"));
  const range = rangeFor(period, custom);

  const view = useMemo(() => {
    const inRange = transactions.filter((t) => t.transaction_date >= range.from && t.transaction_date <= range.to);
    const t = totals(inRange);
    const all = totals(transactions);
    const now = new Date();
    const monthR = { from: iso(startOfMonth(now)), to: iso(endOfMonth(now)) };
    const monthTx = transactions.filter((x) => x.transaction_date >= monthR.from && x.transaction_date <= monthR.to);
    const statuses = budgetStatuses(budgets, monthTx, categories);
    const overall = statuses.find((s) => s.budget.category_id === null);
    const exceeded = statuses.filter((s) => s.state === "over");
    const days = differenceInCalendarDays(parseISO(range.to), parseISO(range.from)) + 1;
    const ieData = days <= 31 ? byDay(inRange, range) : byMonth(inRange, range);
    const last12: DateRange = { from: iso(startOfMonth(subMonths(now, 11))), to: iso(endOfMonth(now)) };
    const monthly = byMonth(transactions.filter((x) => x.transaction_date >= last12.from && x.transaction_date <= last12.to), last12);
    const yearly = byYear(transactions).map((y) => ({ ...y, label: y.year }));
    const goalTarget = goals.reduce((s, g) => s + g.target_amount, 0);
    const goalSaved = goals.reduce((s, g) => s + Math.min(g.current_amount, g.target_amount), 0);
    const today = todayISO();
    const due = recurring.filter((r) => r.is_active && r.next_due_date <= today);
    const unusual = unusualSpending({ transactions, categories }, now);
    const bills = upcomingBills(recurring, now, 14).filter((r) => r.type === "expense");
    const trend = savingsTrend(transactions, categories, now);
    return { inRange, t, all, statuses, overall, exceeded, ieData, monthly, yearly, goalTarget, goalSaved, due, unusual, bills, trend, cats: byCategory(inRange, categories) };
  }, [transactions, budgets, goals, recurring, categories, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <div className="flex justify-center py-24"><Spinner /></div>;

  const greeting = profile?.display_name ? `Hi, ${profile.display_name.split(" ")[0]}` : "Overview";
  const empty = transactions.length === 0;

  return (
    <>
      <PageHeader
        title={greeting}
        subtitle={`${date(range.from)} – ${date(range.to)}`}
        actions={<PeriodFilter period={period} setPeriod={setPeriod} custom={custom} setCustom={setCustom} />}
      />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}

      {(view.exceeded.length > 0 || view.due.length > 0 || view.unusual.length > 0) && (
        <div className="mb-6 space-y-2">
          {view.exceeded.map((s) => (
            <Alert key={s.budget.id} tone="expense">
              <span className="flex items-center gap-2"><AlertTriangle className="size-4 shrink-0" /> {s.name} is over budget this month by {money(-s.remaining)}.</span>
            </Alert>
          ))}
          {view.unusual.slice(0, 3).map((u) => (
            <Alert key={`u-${u.id}`} tone="warn">
              <span className="flex flex-wrap items-center gap-2"><TrendingUp className="size-4 shrink-0" /> <b>{u.name}</b> is {u.ratio >= 1.95 ? `${(Math.round(u.ratio * 10) / 10).toString()}×` : `${Math.round((u.ratio - 1) * 100)}% above`} your usual this month: {money(u.current)} so far vs about {money(u.usual)} a month.</span>
            </Alert>
          ))}
          {view.due.length > 0 && (
            <Alert tone="accent">
              <span className="flex flex-wrap items-center gap-2"><Repeat className="size-4" /> {view.due.length} recurring {view.due.length === 1 ? "item is" : "items are"} due for review. <Link href="/recurring" className="font-medium underline">Review and confirm</Link></span>
            </Alert>
          )}
        </div>
      )}

      {empty ? (
        <Card>
          <EmptyState
            icon={<Wallet className="size-6" />}
            title="No transactions yet"
            body="Add your first income or expense to see your financial overview. Nothing is pre-filled — everything here comes from what you enter."
            action={
              <div className="flex gap-2">
                <Button onClick={() => openAdd("expense")}><Plus className="size-4" /> Add expense</Button>
                <Button variant="secondary" onClick={() => openAdd("income")}>Add income</Button>
              </div>
            }
          />
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Income" value={money(view.t.income)} icon={<ArrowDownRight className="size-4" />} tone="income" sub="Selected period" />
            <Stat label="Expenses" value={money(view.t.expense)} icon={<ArrowUpRight className="size-4" />} tone="expense" sub="Selected period" />
            <Stat
              label="Savings"
              value={money(view.t.net, { sign: true })}
              icon={<PiggyBank className="size-4" />}
              sub={view.t.income > 0 ? `${Math.round(pct(view.t.net, view.t.income))}% of income saved` : "Income minus expenses"}
            />
            <Stat label="Available balance" value={money(view.all.net)} icon={<Wallet className="size-4" />} sub="All-time income minus expenses" />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Monthly spending budget</span>
                <Link href="/budgets" className="text-xs text-muted hover:text-text">Manage</Link>
              </div>
              {view.overall ? (
                <div className="mt-3 space-y-2">
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="tabular"><b className="text-base">{money(view.overall.spent)}</b> <span className="text-muted">of {money(view.overall.budget.amount)}</span></span>
                    {view.overall.state === "over" ? <Badge tone="expense">Over by {money(-view.overall.remaining)}</Badge> : <span className="text-xs text-muted tabular">{money(view.overall.remaining)} left</span>}
                  </div>
                  <Progress value={view.overall.percent} tone={view.overall.state === "over" ? "expense" : view.overall.state === "warn" ? "warn" : "accent"} />
                  <p className="text-xs text-muted">This calendar month</p>
                </div>
              ) : (
                <p className="mt-3 text-sm text-muted">No monthly budget set. <Link href="/budgets" className="text-accent">Create one</Link></p>
              )}
            </Card>
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Savings goals</span>
                <Link href="/goals" className="text-xs text-muted hover:text-text">Manage</Link>
              </div>
              {goals.length ? (
                <div className="mt-3 space-y-2">
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="tabular"><b className="text-base">{money(view.goalSaved)}</b> <span className="text-muted">of {money(view.goalTarget)}</span></span>
                    <span className="text-xs text-muted">{goals.length} {goals.length === 1 ? "goal" : "goals"}</span>
                  </div>
                  <Progress value={pct(view.goalSaved, view.goalTarget)} tone="income" />
                  <p className="text-xs text-muted">{Math.round(pct(view.goalSaved, view.goalTarget))}% saved across all goals</p>
                </div>
              ) : (
                <p className="mt-3 text-sm text-muted flex items-center gap-1"><Target className="size-4" /> No goals yet. <Link href="/goals" className="text-accent">Add a goal</Link></p>
              )}
            </Card>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <SavingsPaceCard trend={view.trend} />
            <Card>
              <CardHeader title="Upcoming bills" subtitle="Next 14 days, from your recurring schedules" action={<Link href="/recurring" className="text-xs text-muted hover:text-text">Manage</Link>} />
              {view.bills.length ? (
                <ul className="divide-y divide-border px-5 pb-2">
                  {view.bills.slice(0, 6).map((b) => (
                    <li key={b.id} className="flex items-center gap-3 py-3">
                      <CalendarClock className={`size-4 shrink-0 ${b.overdue ? "text-expense" : b.dueToday ? "text-warn" : "text-muted"}`} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{b.description}</div>
                        <div className="text-xs text-muted">{FREQUENCY_LABELS[b.frequency]} · {b.overdue ? <span className="text-expense">overdue since {date(b.next_due_date)}</span> : b.dueToday ? <span className="text-warn">due today</span> : `due ${date(b.next_due_date)}`}</div>
                      </div>
                      <span className="text-sm font-semibold tabular">{money(b.amount)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 pb-5 text-sm text-muted">No bills due in the next 14 days. Bills come from the recurring schedules you set up.</p>
              )}
            </Card>
          </div>

          <div className="grid gap-3 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader title="Income vs expenses" subtitle="Selected period" />
              <div className="p-5 pt-3">
                {view.inRange.length ? <IncomeExpenseBars data={view.ieData} /> : <p className="py-16 text-center text-sm text-muted">No transactions in this period.</p>}
              </div>
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader title="Spending by category" subtitle="Selected period" />
              <div className="p-5 pt-3">
                {view.cats.length ? <CategoryDonut data={view.cats} /> : <p className="py-16 text-center text-sm text-muted">No expenses in this period.</p>}
              </div>
            </Card>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <Card>
              <CardHeader title="Monthly spending trend" subtitle="Last 12 months" />
              <div className="p-5 pt-3"><TrendArea data={view.monthly as unknown as Record<string, string | number>[]} dataKey="expense" name="Spending" /></div>
            </Card>
            <Card>
              <CardHeader title="Annual spending" subtitle="By calendar year" />
              <div className="p-5 pt-3"><SimpleBars data={view.yearly as unknown as Record<string, string | number>[]} dataKey="expense" name="Spending" /></div>
            </Card>
          </div>

          <Card>
            <CardHeader title="Recent transactions" action={<Link href="/transactions" className="text-xs text-muted hover:text-text">View all</Link>} />
            <ul className="divide-y divide-border px-5 pb-2 pt-2">
              {transactions.slice(0, 6).map((t) => {
                const c = categories.find((x) => x.id === t.category_id);
                return (
                  <li key={t.id} className="flex items-center gap-3 py-3">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: c?.color ?? "#94a3b8" }} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{t.description}</div>
                      <div className="text-xs text-muted">{c?.name ?? "Uncategorized"} · {date(t.transaction_date)}</div>
                    </div>
                    <span className={`text-sm font-semibold tabular ${t.type === "income" ? "text-income" : ""}`}>
                      {t.type === "income" ? "+" : "−"}{money(t.amount)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      )}
    </>
  );
}
