/**
 * Builds a compact summary of one user's finances for the AI assistant. It sends totals and
 * category breakdowns plus a short list of recent large expenses, not the full transaction list.
 */
import { endOfMonth, format, startOfMonth, subDays, subMonths } from "date-fns";
import type { Budget, Category, Debt, RecurringTransaction, SavingsGoal, Transaction } from "./types";
import { byCategory, totals } from "./calc";
import { budgetStatuses } from "./budget";
import { savingsTrend, goalForecast } from "./forecast";
import { unusualSpending, upcomingBills } from "./assistant";
import { simulatePayoff } from "./payoff";
import { iso } from "./periods";

export interface ContextInput {
  transactions: Transaction[];
  categories: Category[];
  budgets: Budget[];
  goals: SavingsGoal[];
  recurring: RecurringTransaction[];
  debts: Debt[];
  currency: string;
}

export function buildFinanceContext(d: ContextInput, today = new Date()) {
  const months = Array.from({ length: 6 }, (_, i) => subMonths(today, i));
  const monthly = months.map((m) => {
    const from = iso(startOfMonth(m));
    const to = iso(endOfMonth(m));
    const tx = d.transactions.filter((t) => t.transaction_date >= from && t.transaction_date <= to);
    const t = totals(tx);
    return {
      month: format(m, "yyyy-MM") + (m === today ? " (so far)" : ""),
      income: t.income,
      spending: t.expense,
      saved: t.net,
      top_categories: byCategory(tx, d.categories).slice(0, 6).map((c) => ({ category: c.name, spent: c.value })),
    };
  });
  const monthTx = d.transactions.filter((t) => t.transaction_date >= iso(startOfMonth(today)));
  const trend = savingsTrend(d.transactions, d.categories, today);
  const cat = new Map(d.categories.map((c) => [c.id, c.name]));
  const since = iso(subDays(today, 90));
  const all = totals(d.transactions);
  return {
    today: iso(today),
    currency: d.currency,
    all_time: { income: all.income, spending: all.expense, balance: all.net, transactions: d.transactions.length },
    last_6_months: monthly,
    savings_pace: trend.current
      ? { avg_saved_per_month: trend.current.avgNet, avg_income: trend.current.avgIncome, avg_spending: trend.current.avgExpense, months_used: trend.current.months, change_drivers: trend.drivers.slice(0, 5).map((x) => ({ what: x.name, effect_per_month: x.effect })) }
      : "not enough complete months yet",
    budgets_this_month: budgetStatuses(d.budgets, monthTx, d.categories).map((s) => ({ budget: s.name, limit: Number(s.budget.amount), spent: s.spent, status: s.state })),
    goals: d.goals.map((g) => {
      const f = goalForecast(g, trend, today);
      return { name: g.name, target: g.target_amount, saved: g.current_amount, target_date: g.target_date, forecast: f.status, months_to_goal: f.monthsToGoal ?? null, eta: f.eta ?? null };
    }),
    debts: d.debts.length
      ? { list: d.debts.map((x) => ({ name: x.name, type: x.kind, balance: x.balance, apr_percent: x.apr, min_payment: x.min_payment })), payoff_with_minimums_avalanche: (() => { const p = simulatePayoff(d.debts, 0, "avalanche"); return { months: p.months, total_interest: p.totalInterest }; })() }
      : "none entered",
    recurring_bills: d.recurring.filter((r) => r.is_active).map((r) => ({ description: r.description, type: r.type, amount: r.amount, frequency: r.frequency, next_due: r.next_due_date })),
    upcoming_bills_14_days: upcomingBills(d.recurring, today, 14).filter((b) => b.type === "expense").map((b) => ({ description: b.description, amount: b.amount, due: b.next_due_date })),
    unusual_spending_this_month: unusualSpending(d, today).map((u) => ({ category: u.name, this_month: u.current, usual: u.usual, ratio: Number(u.ratio.toFixed(2)) })),
    biggest_expenses_last_90_days: d.transactions
      .filter((t) => t.type === "expense" && t.transaction_date >= since)
      .sort((a, b) => Number(b.amount) - Number(a.amount))
      .slice(0, 10)
      .map((t) => ({ date: t.transaction_date, description: t.description.slice(0, 60), category: (t.category_id && cat.get(t.category_id)) || "Uncategorized", amount: Number(t.amount) })),
  };
}
