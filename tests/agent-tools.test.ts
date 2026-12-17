/* eslint-disable @typescript-eslint/no-explicit-any -- loose access to tool JSON results in tests */
import { test } from "node:test";
import assert from "node:assert/strict";
import { runTool, monthsToTarget, monthlyNeeded, type ToolData, type ToolState } from "../src/lib/agent-tools";
import { answer } from "../src/lib/assistant";
import type { Category, Transaction } from "../src/lib/types";

const cat = (id: string, name: string): Category => ({ id, user_id: "u", name, kind: "expense", color: "#000", created_at: "", updated_at: "" });
const tx = (p: Partial<Transaction>): Transaction => ({ id: Math.random().toString(), user_id: "u", type: "expense", amount: 0, category_id: null, description: "x", transaction_date: "2026-12-01", payment_method: null, notes: null, recurring_id: null, created_at: "", updated_at: "", ...p });
const today = new Date(2026, 11, 17);
const months = ["2026-09", "2026-10", "2026-11"];
const data: ToolData = {
  categories: [cat("food", "Eating out"), cat("rent", "Rent")],
  transactions: months.flatMap((m) => [
    tx({ type: "income", amount: 5000, transaction_date: `${m}-01` }),
    tx({ amount: 2000, category_id: "rent", transaction_date: `${m}-02` }),
    tx({ amount: 1000, category_id: "food", description: "Pizza place", transaction_date: `${m}-10` }),
  ]),
  budgets: [], goals: [], recurring: [],
  debts: [{ id: "d", user_id: "u", name: "Card", kind: "credit_card", balance: 3000, apr: 36, min_payment: 150, due_day: null, notes: null, created_at: "" }],
  currency: "USD",
};

test("target maths", () => {
  assert.equal(monthsToTarget(10000, 1000), 10);
  assert.equal(monthlyNeeded(12000, 12), 1000);
  assert.equal(monthlyNeeded(12000, 12, 12000), 0);
  assert.ok(monthlyNeeded(12000, 12, 0, 6) < 1000);
});

test("plan_target uses the user's own pace and categories", () => {
  const r = runTool("plan_target", { target_amount: 100000, months: 24 }, data, today, {}) as any;
  assert.equal(r.current_pace.avg_saved_per_month, 2000);
  assert.equal(r.current_pace.savings_rate_percent, 40);
  assert.equal(r.at_current_pace.months, 50);
  const t24 = r.timelines.find((t: any) => t.months === 24);
  assert.equal(Math.round(t24.needed_per_month), 4167);
  assert.equal(r.biggest_spending_categories_avg_per_month[0].name, "Rent");
});

test("what_if cuts a category and shortens the timeline", () => {
  const r = runTool("what_if", { cuts: [{ category: "eating", percent: 30 }], target_amount: 100000 }, data, today, {}) as any;
  assert.equal(r.extra_saved_per_month, 300);
  assert.equal(r.saved_per_month_after, 2300);
  assert.ok(r.months_to_target_after < r.months_to_target_now);
});

test("search, summary, debts and budgets", () => {
  const s = runTool("search_transactions", { text: "pizza" }, data, today, {}) as any;
  assert.equal(s.matches, 3);
  assert.equal(s.total_spending, 3000);
  const sum = runTool("spending_summary", { from: "2026-10-01", to: "2026-10-31" }, data, today, {}) as any;
  assert.equal(sum.spending, 3000);
  const d = runTool("debt_payoff", { extra_per_month: 200 }, data, today, {}) as any;
  assert.ok(d.with_plan.months < d.minimums_only.months);
  const b = runTool("budget_suggestions", {}, data, today, {}) as any;
  assert.equal(b.suggestions.find((x: any) => x.category === "Eating out").suggested_budget, 900);
});

test("propose tools only prepare an action, and reject bad input", () => {
  const st: ToolState = {};
  runTool("propose_goal", { name: "100k fund", target_amount: 100000, target_date: "2028-12-31" }, data, today, st);
  assert.deepEqual(st.action, { type: "create_goal", name: "100k fund", target_amount: 100000, target_date: "2028-12-31" });
  const st2: ToolState = {};
  assert.ok((runTool("propose_budget", { category: "Nope", amount: 10 }, data, today, st2) as any).error);
  assert.equal(st2.action, undefined);
  runTool("propose_budget", { category: "rent", amount: 1900 }, data, today, st2);
  assert.equal((st2 as ToolState).action?.type, "set_budget");
});

test("rule-based plan asks for missing info and flags a different currency", () => {
  const a = answer("my friend wants to build 100k usd", { ...data, currency: "INR" }, today);
  assert.equal(a.action?.type === "create_goal" && a.action.target_amount, 100000);
  assert.match(a.text, /When do you want to reach it/);
  assert.match(a.text, /already saved/);
  assert.match(a.text, /you said USD/);
});
