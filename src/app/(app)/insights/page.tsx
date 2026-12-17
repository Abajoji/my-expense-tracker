"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { addMonths, isSameMonth, startOfMonth, subMonths } from "date-fns";
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Minus, PiggyBank } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Alert, Button, Card, CardHeader, EmptyState, PageHeader, Segmented, Spinner } from "@/components/ui";
import { StackedCategoryBars } from "@/components/charts/charts";
import { BudgetBar } from "@/components/budget-bars";
import { useData } from "@/lib/use-data";
import { budgetVsActual, categoryAnalysis, monthSummary } from "@/lib/insights";

type Tab = "summary" | "categories" | "budget";

function Delta({ pct, goodWhenUp }: { pct: number | null; goodWhenUp: boolean }) {
  if (pct === null) return <span className="text-xs text-muted">no data last month</span>;
  const r = Math.round(pct);
  if (r === 0) return <span className="flex items-center gap-0.5 text-xs text-muted"><Minus className="size-3" /> same as last month</span>;
  const good = r > 0 === goodWhenUp;
  return (
    <span className={`flex items-center gap-0.5 text-xs ${good ? "text-income" : "text-expense"}`}>
      {r > 0 ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />} {Math.abs(r)}% vs last month
    </span>
  );
}

function Spark({ values, color }: { values: number[]; color: string }) {
  const max = Math.max(...values, 1);
  return (
    <div className="flex h-7 items-end gap-0.5" aria-hidden>
      {values.map((v, i) => (
        <div key={i} className="w-2 rounded-t-sm" style={{ height: `${Math.max(v > 0 ? 8 : 3, (v / max) * 100)}%`, background: v > 0 ? color : "var(--border)", opacity: i === values.length - 1 ? 1 : 0.55 }} />
      ))}
    </div>
  );
}

export default function InsightsPage() {
  const { money, date, categories } = useApp();
  const { transactions, budgets, loading, error } = useData(["transactions", "budgets"]);
  const [tab, setTab] = useState<Tab>("summary");
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const isCurrent = isSameMonth(month, new Date());

  const summary = useMemo(() => monthSummary(transactions, categories, month), [transactions, categories, month]);
  const analysis = useMemo(() => categoryAnalysis(transactions, categories, month, 6), [transactions, categories, month]);
  const bva = useMemo(() => budgetVsActual(budgets, transactions, categories, month), [budgets, transactions, categories, month]);

  const monthNav = (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="sm" aria-label="Previous month" onClick={() => setMonth((m) => subMonths(m, 1))}><ChevronLeft className="size-4" /></Button>
      <span className="min-w-32 text-center text-sm font-medium">{summary.label}</span>
      <Button variant="ghost" size="sm" aria-label="Next month" disabled={isCurrent} onClick={() => setMonth((m) => addMonths(m, 1))}><ChevronRight className="size-4" /></Button>
    </div>
  );

  return (
    <>
      <PageHeader title="Insights" subtitle="Monthly summary, category analysis and budget vs actual." actions={monthNav} />
      <Segmented value={tab} onChange={setTab} className="mb-6 w-full sm:w-auto [&>button]:flex-1" options={[{ value: "summary", label: "Monthly summary" }, { value: "categories", label: "Categories" }, { value: "budget", label: "Budget vs actual" }]} />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {loading ? (
        <div className="flex justify-center py-24"><Spinner /></div>
      ) : transactions.length === 0 ? (
        <Card><EmptyState icon={<PiggyBank className="size-6" />} title="Nothing to analyse yet" body="Add some income and expenses and your insights will appear here." /></Card>
      ) : tab === "summary" ? (
        <div className="space-y-6">
          {summary.partial && <p className="text-xs text-muted">This month so far, compared with the whole of {summary.prevLabel}.</p>}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="p-4"><div className="text-xs text-muted">Income</div><div className="mt-2 truncate text-lg sm:text-xl font-semibold tabular text-income">{money(summary.current.income)}</div><div className="mt-1"><Delta pct={summary.incomeChange} goodWhenUp /></div></Card>
            <Card className="p-4"><div className="text-xs text-muted">Spending</div><div className="mt-2 truncate text-lg sm:text-xl font-semibold tabular text-expense">{money(summary.current.expense)}</div><div className="mt-1"><Delta pct={summary.expenseChange} goodWhenUp={false} /></div></Card>
            <Card className="p-4"><div className="text-xs text-muted">Saved</div><div className="mt-2 truncate text-lg sm:text-xl font-semibold tabular">{money(summary.current.net, { sign: true })}</div><div className="mt-1 text-xs text-muted">{summary.savingsRate === null ? "No income recorded" : `${Math.round(summary.savingsRate)}% of income`}</div></Card>
            <Card className="p-4"><div className="text-xs text-muted">Average per day</div><div className="mt-2 truncate text-lg sm:text-xl font-semibold tabular">{money(summary.perDay)}</div><div className="mt-1 text-xs text-muted">{summary.count} transactions</div></Card>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <Card>
              <CardHeader title="What changed" subtitle={`Spending by category vs ${summary.prevLabel}`} />
              {summary.changes.length ? (
                <ul className="divide-y divide-border px-5 pb-2">
                  {summary.changes.slice(0, 8).map((c) => (
                    <li key={c.id || "none"} className="flex items-center gap-3 py-3 text-sm">
                      <span className="size-2.5 shrink-0 rounded-sm" style={{ background: c.color }} />
                      <span className="min-w-0 flex-1 truncate">{c.name}</span>
                      <span className="hidden shrink-0 text-xs text-muted tabular sm:inline">{money(c.previous)} → <b className="text-text">{money(c.current)}</b></span>
                      <span className="shrink-0 text-xs font-medium tabular sm:hidden">{money(c.current)}</span>
                      <span className={`shrink-0 text-right text-xs font-medium tabular sm:w-24 ${c.delta > 0 ? "text-expense" : c.delta < 0 ? "text-income" : "text-muted"}`}>{c.delta === 0 ? "no change" : money(c.delta, { sign: true })}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="px-5 pb-5 text-sm text-muted">No spending in either month.</p>}
            </Card>
            <Card>
              <CardHeader title="Biggest expenses" action={<Link href="/transactions" className="text-xs text-muted hover:text-text">All transactions</Link>} />
              {summary.biggest.length ? (
                <ul className="divide-y divide-border px-5 pb-2">
                  {summary.biggest.map((t) => {
                    const c = categories.find((x) => x.id === t.category_id);
                    return (
                      <li key={t.id} className="flex items-center gap-3 py-3">
                        <span className="size-2.5 shrink-0 rounded-full" style={{ background: c?.color ?? "#94a3b8" }} />
                        <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{t.description}</div><div className="text-xs text-muted">{c?.name ?? "Uncategorized"} · {date(t.transaction_date)}</div></div>
                        <span className="text-sm font-semibold tabular">{money(t.amount)}</span>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="px-5 pb-5 text-sm text-muted">No expenses this month.</p>}
            </Card>
          </div>
        </div>
      ) : tab === "categories" ? (
        <div className="space-y-6">
          <Card>
            <CardHeader title="Spending by category" subtitle={`Last 6 months to ${summary.label}`} />
            <div className="p-5 pt-3">{analysis.rows.length ? <StackedCategoryBars labels={analysis.monthLabels} rows={analysis.rows} /> : <p className="py-12 text-center text-sm text-muted">No expenses in these months.</p>}</div>
          </Card>
          <Card>
            <CardHeader title="Category breakdown" subtitle="6-month total, monthly average, and this month vs last" />
            <div className="overflow-x-auto px-5 pb-3">
              <table className="w-full min-w-[560px] text-sm">
                <thead><tr className="text-left text-xs text-muted"><th className="py-2 font-medium">Category</th><th className="py-2 font-medium">Trend</th><th className="py-2 text-right font-medium">6-mo total</th><th className="py-2 text-right font-medium">Avg / month</th><th className="py-2 text-right font-medium">{summary.label.split(" ")[0]}</th><th className="py-2 text-right font-medium">Change</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {analysis.rows.map((r) => (
                    <tr key={r.id || "none"}>
                      <td className="py-3"><span className="flex items-center gap-2"><span className="size-2.5 shrink-0 rounded-sm" style={{ background: r.color }} /><span className="truncate">{r.name}</span><span className="text-xs text-muted tabular">{Math.round(r.share)}%</span></span></td>
                      <td className="py-3"><Spark values={r.series} color={r.color} /></td>
                      <td className="py-3 text-right tabular">{money(r.total)}</td>
                      <td className="py-3 text-right tabular text-muted">{money(r.average)}</td>
                      <td className="py-3 text-right font-medium tabular">{money(r.current)}</td>
                      <td className={`py-3 text-right text-xs tabular ${r.pct === null ? "text-muted" : r.pct > 0 ? "text-expense" : r.pct < 0 ? "text-income" : "text-muted"}`}>{r.pct === null ? (r.current > 0 ? "new" : "—") : `${r.pct > 0 ? "+" : ""}${Math.round(r.pct)}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : (
        <div className="space-y-6">
          {bva.overall ? (
            <Card className="p-5"><BudgetBar s={bva.overall} /></Card>
          ) : null}
          <Card>
            <CardHeader title="By category" subtitle="Bar = spent, line = budget" action={<Link href="/budgets" className="text-xs text-muted hover:text-text">Edit budgets</Link>} />
            <div className="space-y-5 p-5 pt-4">
              {bva.rows.length ? bva.rows.map((s) => <BudgetBar key={s.budget.id} s={s} />) : (
                <p className="text-sm text-muted">No category budgets yet. <Link href="/budgets" className="text-accent">Set one up</Link> to compare it with what you actually spend.</p>
              )}
            </div>
          </Card>
          {bva.unbudgeted.length > 0 && (
            <Card>
              <CardHeader title="Spending without a budget" subtitle="Consider adding budgets for the big ones" />
              <ul className="divide-y divide-border px-5 pb-2">
                {bva.unbudgeted.map((u) => (
                  <li key={u.id || "none"} className="flex items-center gap-3 py-3 text-sm">
                    <span className="size-2.5 shrink-0 rounded-sm" style={{ background: u.color }} />
                    <span className="min-w-0 flex-1 truncate">{u.name}</span>
                    <span className="font-medium tabular">{money(u.spent)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
