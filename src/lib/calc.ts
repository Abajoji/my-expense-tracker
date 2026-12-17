import { format, parseISO } from "date-fns";
import type { Category, Transaction } from "./types";
import { cents } from "./format";
import { monthsBetween, type DateRange } from "./periods";

export function totals(txs: Transaction[]) {
  let income = 0;
  let expense = 0;
  for (const t of txs) {
    if (t.type === "income") income += Number(t.amount);
    else expense += Number(t.amount);
  }
  return { income: cents(income), expense: cents(expense), net: cents(income - expense) };
}

export interface CategorySlice {
  id: string | null;
  name: string;
  color: string;
  value: number;
}

export function byCategory(txs: Transaction[], categories: Category[], type: "expense" | "income" = "expense"): CategorySlice[] {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const map = new Map<string | null, number>();
  for (const t of txs) {
    if (t.type !== type) continue;
    // Unknown (e.g. just-deleted) categories are grouped with Uncategorized.
    const key = t.category_id && catById.has(t.category_id) ? t.category_id : null;
    map.set(key, (map.get(key) ?? 0) + Number(t.amount));
  }
  return [...map.entries()]
    .map(([id, value]) => {
      const c = id ? catById.get(id) : undefined;
      return { id, name: c?.name ?? "Uncategorized", color: c?.color ?? "#94a3b8", value: cents(value) };
    })
    .sort((a, b) => b.value - a.value);
}

export interface MonthPoint {
  key: string; // yyyy-MM
  label: string;
  income: number;
  expense: number;
  net: number;
}

export function byMonth(txs: Transaction[], range: DateRange): MonthPoint[] {
  const keys = monthsBetween(range);
  const map = new Map(keys.map((k) => [k, { income: 0, expense: 0 }]));
  for (const t of txs) {
    const k = t.transaction_date.slice(0, 7);
    const m = map.get(k);
    if (!m) continue;
    if (t.type === "income") m.income += Number(t.amount);
    else m.expense += Number(t.amount);
  }
  return keys.map((k) => {
    const m = map.get(k)!;
    return {
      key: k,
      label: format(parseISO(k + "-01"), keys.length > 12 ? "MMM yy" : "MMM"),
      income: cents(m.income),
      expense: cents(m.expense),
      net: cents(m.income - m.expense),
    };
  });
}

export function byYear(txs: Transaction[]) {
  const map = new Map<string, { income: number; expense: number }>();
  for (const t of txs) {
    const y = t.transaction_date.slice(0, 4);
    const m = map.get(y) ?? { income: 0, expense: 0 };
    if (t.type === "income") m.income += Number(t.amount);
    else m.expense += Number(t.amount);
    map.set(y, m);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([year, m]) => ({ year, income: cents(m.income), expense: cents(m.expense), net: cents(m.income - m.expense) }));
}

export function byDay(txs: Transaction[], range: DateRange) {
  const out: { key: string; label: string; income: number; expense: number }[] = [];
  const start = parseISO(range.from);
  const end = parseISO(range.to);
  const map = new Map<string, { income: number; expense: number }>();
  for (const t of txs) {
    const m = map.get(t.transaction_date) ?? { income: 0, expense: 0 };
    if (t.type === "income") m.income += Number(t.amount);
    else m.expense += Number(t.amount);
    map.set(t.transaction_date, m);
  }
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const k = format(d, "yyyy-MM-dd");
    const m = map.get(k) ?? { income: 0, expense: 0 };
    out.push({ key: k, label: format(d, "MMM d"), income: cents(m.income), expense: cents(m.expense) });
  }
  return out;
}

/** Months remaining from today until target date (min 1). */
export function monthsUntil(targetISO: string, now = new Date()) {
  const t = parseISO(targetISO);
  const months = (t.getFullYear() - now.getFullYear()) * 12 + (t.getMonth() - now.getMonth()) + (t.getDate() >= now.getDate() ? 0 : -1);
  return months;
}

export function goalStats(goal: { target_amount: number; current_amount: number; target_date: string | null }, now = new Date()) {
  const target = Number(goal.target_amount);
  const current = Number(goal.current_amount);
  const remaining = cents(Math.max(0, target - current));
  const progress = target > 0 ? Math.min(100, (current / target) * 100) : 0;
  const complete = current >= target;
  let monthly: number | null = null;
  let overdue = false;
  if (goal.target_date && !complete) {
    const m = monthsUntil(goal.target_date, now);
    if (m < 0) overdue = true;
    monthly = cents(remaining / Math.max(1, m + 1));
  }
  return { target, current, remaining, progress, complete, monthly, overdue };
}
