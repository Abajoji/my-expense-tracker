"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { differenceInCalendarDays, format, parseISO, startOfMonth, endOfMonth } from "date-fns";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Repeat, Wallet, PiggyBank, Target, TrendingUp, CalendarClock } from "lucide-react";
import { SavingsPaceCard } from "@/components/savings-pace";
import { BudgetBar } from "@/components/budget-bars";
import { CountUp } from "@/components/count-up";
import { savingsTrend } from "@/lib/forecast";
import { unusualSpending, upcomingBills } from "@/lib/assistant";
import { FREQUENCY_LABELS } from "@/lib/types";
import { useApp } from "@/components/app-context";
import { PeriodFilter } from "@/components/period-filter";
import { Alert, Card, CardHeader, PageHeader, Progress, Spinner } from "@/components/ui";
import { CategoryDonut, IncomeExpenseBars } from "@/components/charts/charts";
import { useData } from "@/lib/use-data";
import { byCategory, byDay, byMonth, totals } from "@/lib/calc";
import { iso, rangeFor, todayISO, type DateRange, type PeriodKey } from "@/lib/periods";
import { budgetStatuses } from "@/lib/budget";
import { pct } from "@/lib/format";
import { nextBill, safeToSpend, scheduleFromSettings } from "@/lib/money-plan";
import { QuickAddBox } from "@/components/quick-add";
import { Onboarding } from "@/components/onboarding";
import { SafeToSpendCard } from "@/components/safe-to-spend";

function Stat({ label, value, sub, icon, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon: React.ReactNode; tone?: "income" | "expense" }) {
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
  const { money, categories, date, profile, settings } = useApp();
  const { transactions, budgets, goals, recurring, debts, loading, error } = useData(["transactions", "budgets", "goals", "recurring", "debts"]);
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
    const goalTarget = goals.reduce((s, g) => s + g.target_amount, 0);
    const goalSaved = goals.reduce((s, g) => s + Math.min(g.current_amount, g.target_amount), 0);
    const today = todayISO();
    const due = recurring.filter((r) => r.is_active && r.next_due_date <= today);
    const unusual = unusualSpending({ transactions, categories }, now);
    const bills = upcomingBills(recurring, now, 14).filter((r) => r.type === "expense");
    const trend = savingsTrend(transactions, categories, now);
    const safe = safeToSpend({ transactions, recurring, debts, avgIncome: trend.current?.avgIncome ?? null, savingsPct: settings.split_savings ?? 20, pay: scheduleFromSettings(settings), monthlyIncome: settings.monthly_income != null ? Number(settings.monthly_income) : null }, now);
    const todayTx = transactions.filter((x) => x.transaction_date === today);
    const todaySpent = todayTx.filter((x) => x.type === "expense").reduce((sum, x) => sum + Number(x.amount), 0);
    const next = nextBill(recurring, debts, now);
    return { inRange, t, all, statuses, overall, exceeded, ieData, goalTarget, goalSaved, due, unusual, bills, trend, safe, todayTx, todaySpent, next, cats: byCategory(inRange, categories) };
  }, [transactions, budgets, goals, recurring, debts, categories, settings.split_savings, settings.payday_day, settings.payday_day2, settings.pay_frequency, settings.pay_weekday, settings.pay_anchor, settings.monthly_income, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <div className="flex justify-center py-24"><Spinner /></div>;

  const greeting = profile?.display_name ? `Hi, ${profile.display_name.split(" ")[0]}` : "Overview";
  const empty = transactions.length === 0;

  const alerts = [
    ...view.exceeded.map((s) => (
      <Alert key={s.budget.id} tone="expense">
        <span className="flex items-center gap-2"><AlertTriangle className="size-4 shrink-0" /> {s.name} is over budget this month by {money(-s.remaining)}.</span>
      </Alert>
    )),
    ...view.unusual.map((u) => (
      <Alert key={`u-${u.id}`} tone="warn">
        <span className="flex flex-wrap items-center gap-2"><TrendingUp className="size-4 shrink-0" /> <b>{u.name}</b> is {u.ratio >= 1.95 ? `${(Math.round(u.ratio * 10) / 10).toString()}×` : `${Math.round((u.ratio - 1) * 100)}% above`} your usual this month ({money(u.current)} vs about {money(u.usual)}).</span>
      </Alert>
    )),
    ...(view.due.length > 0 ? [
      <Alert key="due" tone="accent">
        <span className="flex flex-wrap items-center gap-2"><Repeat className="size-4" /> {view.due.length} recurring {view.due.length === 1 ? "item is" : "items are"} due for review. <Link href="/recurring" className="font-medium underline">Review and confirm</Link></span>
      </Alert>,
    ] : []),
  ];
  const catBudgets = view.statuses.filter((s) => s.budget.category_id !== null).sort((a, b) => b.percent - a.percent);

  return (
    <>
      <PageHeader
        title={greeting}
        subtitle={`${date(range.from)} – ${date(range.to)}`}
        actions={<PeriodFilter period={period} setPeriod={setPeriod} custom={custom} setCustom={setCustom} />}
      />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}


      {!settings.onboarded_at && empty ? (
        <Onboarding />
      ) : (
        <div className="mb-6 space-y-3">
          <SafeToSpendCard s={view.safe} />
          <QuickAddBox history={transactions} />
          <div className="grid gap-3 md:grid-cols-2">
            <Card>
              <CardHeader title="Today" subtitle={view.todayTx.length ? `${money(view.todaySpent)} spent` : undefined} />
              {view.todayTx.length ? (
                <ul className="divide-y divide-border px-5 pb-2">
                  {view.todayTx.slice(0, 6).map((t) => (
                    <li key={t.id} className="flex items-center gap-3 py-2.5">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: categories.find((c) => c.id === t.category_id)?.color ?? "#94a3b8" }} />
                      <span className="min-w-0 flex-1 truncate text-sm">{t.description}</span>
                      <span className={`text-sm font-semibold tabular ${t.type === "income" ? "text-income" : ""}`}>{t.type === "income" ? "+" : "−"}{money(t.amount)}</span>
                    </li>
                  ))}
                  {view.todayTx.length > 6 && <li className="py-2 text-xs text-muted"><Link href="/transactions">+ {view.todayTx.length - 6} more</Link></li>}
                </ul>
              ) : <p className="px-5 pb-5 text-sm text-muted">Nothing added today yet.</p>}
            </Card>
            <Card className="p-5">
              <div className="flex items-center justify-between"><span className="text-sm font-semibold">Next bill</span><Link href="/recurring" className="text-xs text-muted hover:text-text">All bills</Link></div>
              {view.next ? (
                <div className="mt-3 flex items-center gap-3">
                  <CalendarClock className="size-5 shrink-0 text-accent" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{view.next.name}</div>
                    <div className="text-xs text-muted">{view.next.date < todayISO() ? <span className="text-expense">overdue since {date(view.next.date)}</span> : view.next.date === todayISO() ? <span className="text-warn">due today</span> : `due ${format(parseISO(view.next.date), "EEEE, d MMM")}`}</div>
                  </div>
                  <span className="font-semibold tabular">{money(view.next.amount)}</span>
                </div>
              ) : <p className="mt-3 text-sm text-muted">No bills set up. Add rent, EMIs or subscriptions in <Link href="/recurring" className="text-accent">Bills & repeats</Link> to get reminders.</p>}
            </Card>
          </div>
        </div>
      )}

      {empty ? null : (
        <div className="space-y-6">
          {alerts.length > 0 && (
            <div className="space-y-2">
              {alerts.slice(0, 3)}
              {alerts.length > 3 && <Link href="/insights" className="block text-xs text-muted hover:text-text">+ {alerts.length - 3} more in Insights</Link>}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Income" value={<CountUp value={view.t.income} format={(n) => money(n)} />} icon={<ArrowDownRight className="size-4" />} tone="income" sub="Selected period" />
            <Stat label="Expenses" value={<CountUp value={view.t.expense} format={(n) => money(n)} />} icon={<ArrowUpRight className="size-4" />} tone="expense" sub="Selected period" />
            <Stat
              label="Savings"
              value={<CountUp value={view.t.net} format={(n) => money(n, { sign: true })} />}
              icon={<PiggyBank className="size-4" />}
              sub={view.t.income > 0 ? `${Math.round(pct(view.t.net, view.t.income))}% of income saved` : "Income minus expenses"}
            />
            <Stat label="Available balance" value={<CountUp value={view.all.net} format={(n) => money(n)} />} icon={<Wallet className="size-4" />} sub="All-time income minus expenses" />
          </div>

          <div className="grid gap-3 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader title="Income vs expenses" subtitle="Selected period" />
              <div className="p-5 pt-3">
                {view.inRange.length ? <IncomeExpenseBars data={view.ieData} /> : <p className="py-16 text-center text-sm text-muted">No transactions in this period.</p>}
              </div>
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader title="Spending by category" subtitle="Selected period" action={<Link href="/insights" className="text-xs text-muted hover:text-text">Analyse</Link>} />
              <div className="p-5 pt-3">
                {view.cats.length ? <CategoryDonut data={view.cats} /> : <p className="py-16 text-center text-sm text-muted">No expenses in this period.</p>}
              </div>
            </Card>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <Card>
              <CardHeader title="Budget vs actual" subtitle="This calendar month" action={<Link href="/insights" className="text-xs text-muted hover:text-text">Details</Link>} />
              <div className="space-y-4 p-5 pt-4">
                {view.overall && <BudgetBar s={view.overall} />}
                {catBudgets.slice(0, 3).map((s) => <BudgetBar key={s.budget.id} s={s} />)}
                {!view.overall && !catBudgets.length && <p className="text-sm text-muted">No budgets yet. <Link href="/budgets" className="text-accent">Create one</Link> to see budget vs actual.</p>}
                {catBudgets.length > 3 && <Link href="/insights" className="block text-xs text-muted hover:text-text">+ {catBudgets.length - 3} more categories</Link>}
              </div>
            </Card>
            <Card>
              <CardHeader title="Upcoming bills" subtitle="Next 14 days, from your recurring schedules" action={<Link href="/recurring" className="text-xs text-muted hover:text-text">Manage</Link>} />
              {view.bills.length ? (
                <ul className="divide-y divide-border px-5 pb-2">
                  {view.bills.slice(0, 5).map((b) => (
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
                <p className="px-5 pb-5 text-sm text-muted">No bills due in the next 14 days.</p>
              )}
            </Card>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <span className="hud-label text-sm font-semibold text-accent">Savings goals</span>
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
            <SavingsPaceCard trend={view.trend} />
          </div>

          <Card>
            <CardHeader title="Recent transactions" action={<Link href="/transactions" className="text-xs text-muted hover:text-text">View all</Link>} />
            <ul className="divide-y divide-border px-5 pb-2 pt-2">
              {transactions.slice(0, 5).map((t) => {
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
          <p className="text-center text-xs text-muted">Monthly trends and category analysis are in <Link href="/insights" className="text-accent">Insights</Link>; quarterly and annual reports in <Link href="/reports" className="text-accent">Reports</Link>.</p>
        </div>
      )}
    </>
  );
}
