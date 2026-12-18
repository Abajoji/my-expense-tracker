import { test } from "node:test";
import assert from "node:assert/strict";
import { safeToSpend, paydaySplit, findSubscriptions, sideIncome, growPlan, prepayVsInvest, sipValue, allocation, taxDeadline } from "../src/lib/money-plan";
import type { Category, Debt, RecurringTransaction, Transaction } from "../src/lib/types";

const cat = (id: string, name: string, kind: Category["kind"] = "expense"): Category => ({ id, user_id: "u", name, kind, color: "#000", created_at: "", updated_at: "" });
const tx = (p: Partial<Transaction>): Transaction => ({ id: Math.random().toString(), user_id: "u", type: "expense", amount: 0, category_id: null, description: "x", transaction_date: "2026-12-01", payment_method: null, notes: null, recurring_id: null, created_at: "", updated_at: "", ...p });
const cats = [cat("rent", "Rent"), cat("food", "Eating out"), cat("sal", "Salary", "income"), cat("free", "Freelance", "income")];
const debt = (p: Partial<Debt>): Debt => ({ id: "d", user_id: "u", name: "Car EMI", kind: "emi", balance: 100000, apr: 9, min_payment: 5000, due_day: 25, notes: null, created_at: "2026-01-01T00:00:00Z", ...p });
const today = new Date(2026, 11, 18);

test("safe to spend subtracts spending, bills still due, EMIs still due and savings", () => {
  const rec: RecurringTransaction = { id: "r", user_id: "u", type: "expense", amount: 1000, category_id: null, description: "Internet", payment_method: null, notes: null, frequency: "monthly", start_date: "2026-01-20", next_due_date: "2026-12-20", end_date: null, is_active: true, last_recorded_date: null, created_at: "", updated_at: "" };
  const s = safeToSpend({ transactions: [tx({ type: "income", amount: 50000 }), tx({ amount: 20000 })], recurring: [rec], debts: [debt({})], avgIncome: 50000, savingsPct: 20 }, today)!;
  assert.equal(s.billsLeft, 1000);
  assert.equal(s.emisLeft, 5000);
  assert.equal(s.savingsTarget, 10000);
  assert.equal(s.left, 14000);
  assert.equal(s.daysLeft, 14);
  assert.equal(s.perDay, 1000);
  assert.equal(safeToSpend({ transactions: [], recurring: [], debts: [], avgIncome: null, savingsPct: 20 }, today), null);
});

test("payday split groups needs and wants", () => {
  const txs = [tx({ type: "income", amount: 10000, transaction_date: "2026-11-01" }), tx({ amount: 4000, category_id: "rent", transaction_date: "2026-11-02" }), tx({ amount: 3500, category_id: "food", transaction_date: "2026-11-03" })];
  const sp = paydaySplit(txs, cats, new Date(2026, 10, 15), { needs: 50, wants: 30, savings: 20 });
  assert.deepEqual(sp.rows.map((r) => [r.key, r.plan, r.actual]), [["needs", 5000, 4000], ["wants", 3000, 3500], ["savings", 2000, 2500]]);
});

test("subscription finder spots monthly repeats and ignores one-offs and known bills", () => {
  const txs = ["2026-09-05", "2026-10-05", "2026-11-05", "2026-12-05"].map((d) => tx({ description: "NETFLIX.COM 1234", amount: 649, transaction_date: d }));
  txs.push(tx({ description: "Dinner", amount: 900, transaction_date: "2026-12-01" }), tx({ description: "Dinner", amount: 2500, transaction_date: "2026-11-01" }));
  const subs = findSubscriptions(txs, [], today);
  assert.equal(subs.length, 1);
  assert.equal(subs[0].every, "month");
  assert.equal(subs[0].yearly, 7788);
  const known = { description: "netflix.com", is_active: true } as RecurringTransaction;
  assert.equal(findSubscriptions(txs, [known], today).length, 0);
});

test("side income separates salary from other income", () => {
  const txs = [tx({ type: "income", amount: 50000, category_id: "sal", transaction_date: "2026-12-01" }), tx({ type: "income", amount: 8000, category_id: "free", transaction_date: "2026-12-10" })];
  const s = sideIncome(txs, cats, today)!;
  assert.equal(s.main, "Salary");
  assert.equal(s.thisMonth, 8000);
  assert.equal(s.sources[0].name, "Freelance");
});

test("grow plan: emergency fund first, costly debt next, then invest", () => {
  const g = growPlan({ avgIncome: 60000, avgExpense: 40000, cashSavings: 100000, debts: [debt({ apr: 36, name: "Card", balance: 20000 })], risk: "medium", years: 10 });
  assert.equal(g.surplus, 20000);
  assert.equal(g.emergencyTarget, 240000);
  assert.equal(g.emergencyGap, 140000);
  assert.equal(g.monthly.toEmergency, 10000);
  assert.equal(g.monthly.toDebt, 5000);
  assert.equal(g.monthly.toInvest, 5000);
  assert.deepEqual(allocation("high", 2), { equity: 10, debt: 80, gold: 10 });
  assert.equal(sipValue(1000, 12, 0), 12000);
  assert.ok(sipValue(1000, 120, 12) > 230000 && sipValue(1000, 120, 12) < 233000);
});

test("prepay vs invest: a 36% card should be prepaid; a 7% loan may favour investing", () => {
  const card = prepayVsInvest(debt({ apr: 36, balance: 50000, min_payment: 2000 }), 3000, 10);
  assert.equal(card.cleared && card.better, "prepay");
  const home = prepayVsInvest(debt({ apr: 7, balance: 500000, min_payment: 6000 }), 2000, 12);
  assert.equal(home.cleared && home.better, "invest");
});

test("tax deadline is the next 31 March", () => {
  assert.equal(taxDeadline(new Date(2026, 11, 18)).deadline, "31 March 2027");
  assert.equal(taxDeadline(new Date(2027, 1, 1)).urgent, true);
  assert.equal(taxDeadline(new Date(2027, 1, 1)).daysLeft, 58);
});
