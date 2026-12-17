import { test } from "node:test";
import assert from "node:assert/strict";
import { totals, byCategory, byMonth, byYear, goalStats } from "../src/lib/calc";
import { budgetStatuses } from "../src/lib/budget";
import { rangeFor, monthRange, quarterRange, yearRange } from "../src/lib/periods";
import { toCSV } from "../src/lib/export";
import { transactionSchema, recurringSchema } from "../src/lib/validation";
import type { Budget, Category, Transaction } from "../src/lib/types";

const cat = (id: string, name: string): Category => ({ id, user_id: "u", name, kind: "expense", color: "#000000", created_at: "", updated_at: "" });
const tx = (p: Partial<Transaction>): Transaction => ({ id: Math.random().toString(), user_id: "u", type: "expense", amount: 0, category_id: null, description: "x", transaction_date: "2026-12-01", payment_method: null, notes: null, recurring_id: null, created_at: "", updated_at: "", ...p });
const cats = [cat("food", "Food"), cat("rent", "Rent")];
const txs = [
  tx({ type: "income", amount: 3000, transaction_date: "2026-12-01" }),
  tx({ amount: 0.1, category_id: "food", transaction_date: "2026-12-02" }),
  tx({ amount: 0.2, category_id: "food", transaction_date: "2026-12-03" }),
  tx({ amount: 1500, category_id: "rent", transaction_date: "2026-12-01" }),
  tx({ amount: 50, category_id: null, transaction_date: "2026-11-15" }),
  tx({ type: "income", amount: 2500, transaction_date: "2025-06-01" }),
];

test("totals are cent-exact (no float drift)", () => {
  const t = totals(txs.filter((x) => x.transaction_date.startsWith("2026-12")));
  assert.deepEqual(t, { income: 3000, expense: 1500.3, net: 1499.7 });
});

test("spending by category sorted, with Uncategorized", () => {
  const c = byCategory(txs, cats);
  assert.equal(c[0].name, "Rent");
  assert.equal(c.find((s) => s.name === "Food")!.value, 0.3);
  assert.equal(c.find((s) => s.name === "Uncategorized")!.value, 50);
});

test("monthly report buckets every month in range, including empty ones", () => {
  const m = byMonth(txs, yearRange(2026));
  assert.equal(m.length, 12);
  assert.equal(m[10].expense, 50);
  assert.equal(m[11].income, 3000);
  assert.equal(m[0].expense, 0);
});

test("annual trend groups by year", () => {
  const y = byYear(txs);
  assert.deepEqual(y.map((r) => r.year), ["2025", "2026"]);
  assert.equal(y[0].income, 2500);
});

test("budget statuses: overall + category, over/warn/ok", () => {
  const budgets: Budget[] = [
    { id: "b1", user_id: "u", category_id: null, amount: 1000, created_at: "", updated_at: "" },
    { id: "b2", user_id: "u", category_id: "food", amount: 0.35, created_at: "", updated_at: "" },
  ];
  const dec = txs.filter((x) => x.transaction_date.startsWith("2026-12"));
  const s = budgetStatuses(budgets, dec, cats);
  const overall = s.find((x) => x.budget.id === "b1")!;
  assert.equal(overall.spent, 1500.3);
  assert.equal(overall.remaining, -500.3);
  assert.equal(overall.state, "over");
  const food = s.find((x) => x.budget.id === "b2")!;
  assert.equal(food.spent, 0.3);
  assert.equal(food.state, "warn");
  assert.equal(food.remaining, 0.05);
});

test("savings goal math", () => {
  const now = new Date(2026, 11, 17);
  const g = goalStats({ target_amount: 1200, current_amount: 300, target_date: "2027-06-17" }, now);
  assert.equal(g.remaining, 900);
  assert.equal(g.progress, 25);
  assert.equal(g.complete, false);
  assert.equal(g.monthly, 128.57); // 900 over 7 months (Dec..Jun)
  const done = goalStats({ target_amount: 100, current_amount: 150, target_date: null }, now);
  assert.equal(done.complete, true);
  assert.equal(done.progress, 100);
  assert.equal(done.remaining, 0);
  const late = goalStats({ target_amount: 100, current_amount: 10, target_date: "2026-01-01" }, now);
  assert.equal(late.overdue, true);
});

test("date ranges", () => {
  const now = new Date(2026, 11, 17); // Thu 17 Dec 2026
  assert.deepEqual(rangeFor("today", undefined, now), { from: "2026-12-17", to: "2026-12-17" });
  assert.deepEqual(rangeFor("week", undefined, now), { from: "2026-12-14", to: "2026-12-20" });
  assert.deepEqual(rangeFor("last_month", undefined, now), { from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(monthRange(2024, 1), { from: "2024-02-01", to: "2024-02-29" });
  assert.deepEqual(quarterRange(2026, 4), { from: "2026-10-01", to: "2026-12-31" });
});

test("CSV export escapes quotes/commas and neutralises formulas", () => {
  const csv = toCSV([{ a: 'He said "hi", ok', b: "=HYPERLINK(1)", c: 12.5 }]);
  assert.ok(csv.includes('"He said ""hi"", ok"'));
  assert.ok(csv.includes("'=HYPERLINK(1)"));
  assert.ok(csv.includes("12.5"));
});

test("client validation", () => {
  assert.equal(transactionSchema.safeParse({ type: "expense", amount: "12.345", category_id: null, description: "x", transaction_date: "2026-12-01", payment_method: "", notes: "" }).success, false);
  assert.equal(transactionSchema.safeParse({ type: "expense", amount: "0", category_id: null, description: "x", transaction_date: "2026-12-01", payment_method: "", notes: "" }).success, false);
  const ok = transactionSchema.safeParse({ type: "income", amount: "1200.50", category_id: null, description: " Pay ", transaction_date: "2026-12-01", payment_method: "", notes: "" });
  assert.ok(ok.success && ok.data.amount === 1200.5 && ok.data.description === "Pay" && ok.data.notes === null);
  assert.equal(recurringSchema.safeParse({ type: "expense", amount: "5", category_id: null, description: "x", payment_method: "", notes: "", frequency: "monthly", start_date: "2026-12-10", end_date: "2026-12-01" }).success, false);
});

import { savingsTrend, goalForecast } from "../src/lib/forecast";

test("savings trend: rolling 3-month pace and category drivers add up", () => {
  const today = new Date(2026, 11, 17);
  const t: Transaction[] = [];
  // Aug..Nov 2026: income 3000/mo, food 500 except Nov food 800, rent 1000
  for (const m of ["08", "09", "10", "11"]) {
    t.push(tx({ type: "income", amount: 3000, transaction_date: `2026-${m}-01` }));
    t.push(tx({ amount: m === "11" ? 800 : 500, category_id: "food", transaction_date: `2026-${m}-05` }));
    t.push(tx({ amount: 1000, category_id: "rent", transaction_date: `2026-${m}-02` }));
  }
  t.push(tx({ amount: 9999, category_id: "food", transaction_date: "2026-12-10" })); // current month ignored
  const tr = savingsTrend(t, cats, today);
  assert.deepEqual(tr.current!.months, ["2026-09", "2026-10", "2026-11"]);
  assert.equal(tr.current!.avgNet, 1400);
  assert.equal(tr.previous!.avgNet, 1500);
  assert.equal(tr.newestMonth, "2026-11");
  assert.equal(tr.droppedMonth, "2026-08");
  assert.equal(tr.drivers[0].name, "Food");
  assert.equal(tr.drivers[0].delta, 100);
  const sum = tr.drivers.reduce((s, d) => s + d.effect, 0);
  assert.equal(Math.round(sum * 100) / 100, -100);
  const f = goalForecast({ target_amount: 10000, current_amount: 2800, target_date: "2027-03-17" }, tr, today);
  assert.equal(f.status, "ok");
  assert.ok(Math.abs(f.monthsToGoal! - 7200 / 1400) < 1e-9);
  assert.ok(f.monthsToGoal! > f.prevMonthsToGoal!); // pushed back
  assert.ok(f.vsTarget! > 0);
});

test("savings trend: no data and not saving", () => {
  const today = new Date(2026, 11, 17);
  assert.equal(savingsTrend([], cats, today).enough, false);
  const only = savingsTrend([tx({ amount: 50, transaction_date: "2026-12-01" })], cats, today);
  assert.equal(only.enough, false);
  const neg = savingsTrend([tx({ amount: 50, transaction_date: "2026-11-01" })], cats, today);
  assert.equal(goalForecast({ target_amount: 100, current_amount: 0, target_date: null }, neg, today).status, "not-saving");
});

import { simulatePayoff } from "../src/lib/payoff";

test("payoff: zero-interest debt with fixed payment finishes on time", () => {
  const r = simulatePayoff([{ id: "a", name: "EMI", balance: 1200, apr: 0, min_payment: 100 }], 0, "avalanche");
  assert.equal(r.months, 12);
  assert.equal(r.totalInterest, 0);
  assert.equal(r.totalPaid, 1200);
});

test("payoff: avalanche pays less interest than snowball, extra beats minimums only", () => {
  const debts = [
    { id: "cc", name: "Card", balance: 3000, apr: 36, min_payment: 90 },
    { id: "ln", name: "Loan", balance: 1000, apr: 10, min_payment: 50 },
  ];
  const av = simulatePayoff(debts, 200, "avalanche");
  const sb = simulatePayoff(debts, 200, "snowball");
  const base = simulatePayoff(debts, 0, "avalanche", false);
  assert.ok(av.months! > 0 && sb.months! > 0);
  assert.ok(av.totalInterest <= sb.totalInterest);
  assert.ok(base.months === null || base.months > av.months!);
  assert.ok(base.totalInterest > av.totalInterest);
  assert.equal(av.debts.find((d) => d.id === "cc")!.order, 1);
  assert.equal(sb.debts.find((d) => d.id === "ln")!.order, 1);
});

test("payoff: payment below interest never finishes and is flagged", () => {
  const r = simulatePayoff([{ id: "x", name: "Card", balance: 10000, apr: 40, min_payment: 100 }], 0, "avalanche");
  assert.equal(r.months, null);
  assert.deepEqual(r.underwater, ["Card"]);
});

import { buildMonthlySummary } from "../src/lib/summary";

test("monthly summary: totals, escaping and empty month", () => {
  const tx = (id: string, type: "income" | "expense", amount: number, date: string, desc = "x"): Transaction => ({ id, user_id: "u", type, amount, category_id: null, description: desc, transaction_date: date, payment_method: null, notes: null, recurring_id: null, created_at: "", updated_at: "" });
  const data = { transactions: [tx("1", "income", 1000, "2026-11-01"), tx("2", "expense", 400, "2026-11-10")], categories: [], budgets: [], goals: [], recurring: [], currency: "USD", name: "<b>Stan</b>" };
  const s = buildMonthlySummary(data, new Date(2026, 10, 15), "https://example.test");
  assert.equal(s.empty, false);
  assert.match(s.text, /Income: \$1,000\.00/);
  assert.match(s.text, /Saved: \$600\.00 \(60% of income\)/);
  assert.ok(!s.html.includes("<b>Stan</b>"));
  assert.equal(buildMonthlySummary(data, new Date(2026, 8, 15), "https://example.test").empty, true);
});

import { monthSummary, categoryAnalysis, budgetVsActual } from "../src/lib/insights";

test("insights: month summary, category analysis and budget vs actual", () => {
  const mk = (id: string, type: "income" | "expense", amount: number, date: string, cat: string | null): Transaction => ({ id, user_id: "u", type, amount, category_id: cat, description: id, transaction_date: date, payment_method: null, notes: null, recurring_id: null, created_at: "", updated_at: "" });
  const cats: Category[] = [{ id: "g", user_id: "u", name: "Groceries", kind: "expense", color: "#f47230", created_at: "", updated_at: "" } as Category, { id: "r", user_id: "u", name: "Rent", kind: "expense", color: "#00b894", created_at: "", updated_at: "" } as Category];
  const txs = [mk("1", "income", 3000, "2026-11-01", null), mk("2", "expense", 1000, "2026-11-02", "r"), mk("3", "expense", 300, "2026-11-10", "g"), mk("4", "expense", 1000, "2026-10-02", "r"), mk("5", "expense", 100, "2026-10-10", "g")];
  const s = monthSummary(txs, cats, new Date(2026, 10, 15), new Date(2026, 11, 17));
  assert.equal(s.current.expense, 1300);
  assert.equal(s.expenseChange, 18.181818181818183);
  assert.equal(s.changes[0].name, "Groceries");
  assert.equal(s.changes[0].delta, 200);
  assert.equal(s.perDay, 43.33);
  const a = categoryAnalysis(txs, cats, new Date(2026, 10, 1), 3);
  assert.deepEqual(a.rows[0].series, [0, 1000, 1000]);
  assert.equal(a.rows[1].pct, 200);
  const budgets = [{ id: "b1", user_id: "u", category_id: "g", amount: 250, created_at: "", updated_at: "" }] as Budget[];
  const bva = budgetVsActual(budgets, txs, cats, new Date(2026, 10, 1));
  assert.equal(bva.rows[0].state, "over");
  assert.deepEqual(bva.unbudgeted.map((u) => u.name), ["Rent"]);
});

import { parseAmount, parseDeadline, isGoalPlanQuestion } from "../src/lib/goal-plan";
import { answer } from "../src/lib/assistant";

test("goal planning: parses amounts, deadlines and builds a confirm-only action", () => {
  assert.equal(parseAmount("my target is to build 50000"), 50000);
  assert.equal(parseAmount("save 5 lakh in 2 years"), 500000);
  assert.equal(parseAmount("save $50k by 2028"), 50000);
  assert.equal(parseAmount("save 50,000 by december 2027"), 50000);
  const today = new Date(2026, 11, 17);
  assert.equal(parseDeadline("save 50000 in 2 years", today)?.getFullYear(), 2028);
  assert.equal(parseDeadline("by march 2027", today)?.getMonth(), 2);
  assert.ok(isGoalPlanQuestion("my target is to build 50000"));
  assert.ok(!isGoalPlanQuestion("how much did i spend in 2026"));
  const a = answer("my target is to build 50000", { transactions: [], categories: [], budgets: [], goals: [], recurring: [], currency: "USD" }, today);
  assert.equal(a.action?.type, "create_goal");
  assert.equal(a.action?.type === "create_goal" && a.action.target_amount, 50000);
  assert.equal(a.rows?.length, 3);
});
