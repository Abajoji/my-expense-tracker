/** Pure calculations for the Insights page: monthly summary, category analysis, budget vs actual. */
import { endOfMonth, format, startOfMonth, subMonths, getDaysInMonth, isSameMonth } from "date-fns";
import type { Budget, Category, Transaction } from "./types";
import { totals } from "./calc";
import { budgetStatuses, type BudgetStatus } from "./budget";
import { cents } from "./format";
import { iso } from "./periods";

const UNCAT = { name: "Uncategorized", color: "#94a3b8" };

function inMonth(txs: Transaction[], month: Date) {
  const from = iso(startOfMonth(month));
  const to = iso(endOfMonth(month));
  return txs.filter((t) => t.transaction_date >= from && t.transaction_date <= to);
}

function spendByCat(txs: Transaction[], known?: Set<string>) {
  const m = new Map<string, number>();
  for (const t of txs) {
    if (t.type !== "expense") continue;
    const k = t.category_id && (!known || known.has(t.category_id)) ? t.category_id : "";
    m.set(k, (m.get(k) ?? 0) + Number(t.amount));
  }
  return m;
}

const change = (cur: number, prev: number) => (prev > 0 ? ((cur - prev) / prev) * 100 : null);

export interface CategoryChange { id: string; name: string; color: string; current: number; previous: number; delta: number; pct: number | null }

export function monthSummary(txs: Transaction[], categories: Category[], month: Date, today = new Date()) {
  const cur = inMonth(txs, month);
  const prev = inMonth(txs, subMonths(month, 1));
  const t = totals(cur);
  const p = totals(prev);
  const cat = new Map(categories.map((c) => [c.id, c]));
  const known = new Set(categories.map((c) => c.id));
  const a = spendByCat(cur, known);
  const b = spendByCat(prev, known);
  const changes: CategoryChange[] = [...new Set([...a.keys(), ...b.keys()])].map((id) => {
    const c = id ? cat.get(id) : undefined;
    const current = cents(a.get(id) ?? 0);
    const previous = cents(b.get(id) ?? 0);
    return { id, name: c?.name ?? UNCAT.name, color: c?.color ?? UNCAT.color, current, previous, delta: cents(current - previous), pct: change(current, previous) };
  }).sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
  const daysCounted = isSameMonth(month, today) ? today.getDate() : getDaysInMonth(month);
  return {
    label: format(month, "MMMM yyyy"),
    prevLabel: format(subMonths(month, 1), "MMMM"),
    partial: isSameMonth(month, today),
    current: t,
    previous: p,
    incomeChange: change(t.income, p.income),
    expenseChange: change(t.expense, p.expense),
    savingsRate: t.income > 0 ? (t.net / t.income) * 100 : null,
    perDay: cents(t.expense / Math.max(1, daysCounted)),
    count: cur.length,
    changes,
    biggest: cur.filter((x) => x.type === "expense").sort((x, y) => Number(y.amount) - Number(x.amount)).slice(0, 5),
  };
}

export interface CategoryTrend {
  id: string; name: string; color: string;
  series: number[]; // one value per month, oldest first
  total: number; average: number; current: number; previous: number; pct: number | null; share: number;
}

/** Spending per category for the `months` months ending with `endMonth` (inclusive). */
export function categoryAnalysis(txs: Transaction[], categories: Category[], endMonth: Date, months = 6) {
  const keys = Array.from({ length: months }, (_, i) => subMonths(endMonth, months - 1 - i));
  const known = new Set(categories.map((c) => c.id));
  const perMonth = keys.map((m) => spendByCat(inMonth(txs, m), known));
  const cat = new Map(categories.map((c) => [c.id, c]));
  const ids = new Set(perMonth.flatMap((m) => [...m.keys()]));
  const grand = perMonth.reduce((s, m) => s + [...m.values()].reduce((a, b) => a + b, 0), 0);
  const rows: CategoryTrend[] = [...ids].map((id) => {
    const c = id ? cat.get(id) : undefined;
    const series = perMonth.map((m) => cents(m.get(id) ?? 0));
    const total = cents(series.reduce((a, b) => a + b, 0));
    const current = series[series.length - 1];
    const previous = series[series.length - 2] ?? 0;
    return { id, name: c?.name ?? UNCAT.name, color: c?.color ?? UNCAT.color, series, total, average: cents(total / months), current, previous, pct: change(current, previous), share: grand ? (total / grand) * 100 : 0 };
  }).sort((a, b) => b.total - a.total);
  return { monthLabels: keys.map((m) => format(m, "MMM")), rows, total: cents(grand) };
}

export interface BudgetVsActual {
  overall: BudgetStatus | null;
  rows: BudgetStatus[];
  unbudgeted: { id: string; name: string; color: string; spent: number }[];
  budgetedTotal: number;
  spentInBudgeted: number;
}

export function budgetVsActual(budgets: Budget[], txs: Transaction[], categories: Category[], month: Date): BudgetVsActual {
  const cur = inMonth(txs, month);
  const st = budgetStatuses(budgets, cur, categories);
  const rows = st.filter((s) => s.budget.category_id !== null).sort((a, b) => b.percent - a.percent);
  const budgeted = new Set(rows.map((r) => r.budget.category_id));
  const cat = new Map(categories.map((c) => [c.id, c]));
  const unbudgeted = [...spendByCat(cur, new Set(categories.map((c) => c.id))).entries()]
    .filter(([id]) => !budgeted.has(id || null))
    .map(([id, v]) => ({ id, name: (id && cat.get(id)?.name) || UNCAT.name, color: (id && cat.get(id)?.color) || UNCAT.color, spent: cents(v) }))
    .sort((a, b) => b.spent - a.spent);
  return {
    overall: st.find((s) => s.budget.category_id === null) ?? null,
    rows,
    unbudgeted,
    budgetedTotal: cents(rows.reduce((s, r) => s + Number(r.budget.amount), 0)),
    spentInBudgeted: cents(rows.reduce((s, r) => s + r.spent, 0)),
  };
}
