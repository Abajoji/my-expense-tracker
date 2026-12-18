import { test } from "node:test";
import assert from "node:assert/strict";
import { isSpendLog, parseSpends } from "../src/lib/quick-add";
import { answer } from "../src/lib/assistant";
import { runTool, type ToolState } from "../src/lib/agent-tools";
import type { Category, Transaction } from "../src/lib/types";

const cat = (id: string, name: string, kind: Category["kind"] = "expense"): Category => ({ id, user_id: "u", name, kind, color: "#000", created_at: "", updated_at: "" });
const cats = [cat("f", "Food"), cat("t", "Transportation"), cat("s", "Salary", "income"), cat("g", "Groceries")];
const today = new Date(2026, 11, 18);
const p = (q: string, hist: Pick<Transaction, "description" | "category_id" | "type">[] = []) => parseSpends(q, cats, hist, today).map((d) => [d.type, d.amount, d.description, d.category_id ?? d.new_category?.name ?? null, d.transaction_date, d.payment_method]);

test("splits and categorises everyday phrases", () => {
  assert.deepEqual(p("spent 450 on Swiggy and 200 petrol"), [["expense", 450, "Swiggy", "f", "2026-12-18", null], ["expense", 200, "Petrol", "t", "2026-12-18", null]]);
  assert.deepEqual(p("chai 20 aur auto 80 yesterday by upi"), [["expense", 20, "Chai", "f", "2026-12-17", "UPI"], ["expense", 80, "Auto", "t", "2026-12-17", "UPI"]]);
  assert.deepEqual(p("got salary 50k"), [["income", 50000, "Salary", "s", "2026-12-18", null]]);
  assert.deepEqual(p("200 petrol 300 food"), [["expense", 200, "Petrol", "t", "2026-12-18", null], ["expense", 300, "Food", "f", "2026-12-18", null]]);
  assert.deepEqual(p("paid rs 1,200 for electricity bill via gpay"), [["expense", 1200, "Electricity bill", "Utilities", "2026-12-18", "UPI"]]);
  assert.deepEqual(p("kal 500 ka petrol dala"), [["expense", 500, "Petrol", "t", "2026-12-17", null]]);
  assert.equal(p("milk 60, vegetables 150; uber 230").length, 3);
});

test("past corrections win for the same merchant", () => {
  assert.equal(p("swiggy 300", [{ description: "Swiggy", category_id: "g", type: "expense" }])[0][3], "g");
});

test("questions and goals are not treated as entries", () => {
  for (const q of ["how much did i spend on food?", "I want to save 50000 in 2 years", "my target is to build 50000", "compare this month with last month"]) assert.equal(isSpendLog(q), false, q);
  assert.equal(isSpendLog("netflix 649"), true);
});

test("assistant returns a confirm-only add_transactions action", () => {
  const a = answer("spent 450 on swiggy and 200 petrol", { transactions: [], categories: cats, budgets: [], goals: [], recurring: [], currency: "INR" }, today);
  assert.equal(a.action?.type, "add_transactions");
  assert.equal(a.action?.type === "add_transactions" && a.action.items.length, 2);
});

test("AI tool maps categories and rejects bad items", () => {
  const st: ToolState = {};
  runTool("propose_transactions", { items: [{ type: "expense", amount: 20, description: "Chai", category: "Food", date: "2026-12-17" }, { type: "expense", amount: -5, description: "x" }, { type: "expense", amount: 99, description: "Gym", category: "Fitness" }] },
    { transactions: [], categories: cats, budgets: [], goals: [], recurring: [], debts: [], currency: "INR" }, today, st);
  const items = st.action?.type === "add_transactions" ? st.action.items : [];
  assert.equal(items.length, 2);
  assert.equal(items[0].category_id, "f");
  assert.equal(items[1].new_category?.name, "Fitness");
});
