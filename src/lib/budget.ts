import type { Budget, Category, Transaction } from "./types";
import { cents } from "./format";

export interface BudgetStatus {
  budget: Budget;
  name: string;
  color: string;
  spent: number;
  remaining: number;
  percent: number;
  state: "ok" | "warn" | "over";
}

/** Spending vs. monthly budgets for the month containing `monthTx` (already filtered to that month). */
export function budgetStatuses(budgets: Budget[], monthTx: Transaction[], categories: Category[]): BudgetStatus[] {
  const expenses = monthTx.filter((t) => t.type === "expense");
  const total = expenses.reduce((s, t) => s + Number(t.amount), 0);
  const byCat = new Map<string, number>();
  for (const t of expenses) if (t.category_id) byCat.set(t.category_id, (byCat.get(t.category_id) ?? 0) + Number(t.amount));
  const cat = new Map(categories.map((c) => [c.id, c]));
  return budgets
    .map((b) => {
      const spent = cents(b.category_id ? byCat.get(b.category_id) ?? 0 : total);
      const amount = Number(b.amount);
      const percent = amount > 0 ? (spent / amount) * 100 : 0;
      const c = b.category_id ? cat.get(b.category_id) : undefined;
      return {
        budget: b,
        name: b.category_id ? c?.name ?? "Deleted category" : "Overall monthly budget",
        color: c?.color ?? "var(--accent)",
        spent,
        remaining: cents(amount - spent),
        percent,
        state: (percent > 100 ? "over" : percent >= 80 ? "warn" : "ok") as BudgetStatus["state"],
      };
    })
    .sort((a, b) => (a.budget.category_id === null ? -1 : b.budget.category_id === null ? 1 : a.name.localeCompare(b.name)));
}
