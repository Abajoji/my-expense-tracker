import { test } from "node:test";
import assert from "node:assert/strict";
import { format } from "date-fns";
import { nextBill, payCycle, safeToSpend, scheduleFromSettings } from "../src/lib/money-plan";
import { parseReceiptText } from "../src/lib/receipt-ocr";
import { checkinMessage } from "../src/lib/checkin";
import type { Debt, RecurringTransaction, Transaction } from "../src/lib/types";

const d = (x: Date) => format(x, "yyyy-MM-dd");
const today = new Date(2026, 11, 18);
const tx = (p: Partial<Transaction>): Transaction => ({ id: Math.random().toString(), user_id: "u", type: "expense", amount: 0, category_id: null, description: "x", transaction_date: "2026-12-01", payment_method: null, notes: null, recurring_id: null, created_at: "", updated_at: "", ...p });
const rec = (p: Partial<RecurringTransaction>): RecurringTransaction => ({ id: "r", user_id: "u", type: "expense", amount: 1000, category_id: null, description: "Internet", payment_method: null, notes: null, frequency: "monthly", start_date: "2026-01-20", next_due_date: "2026-12-20", end_date: null, is_active: true, last_recorded_date: null, created_at: "", updated_at: "", ...p });
const debt = (p: Partial<Debt>): Debt => ({ id: "d", user_id: "u", name: "Car EMI", kind: "emi", balance: 100000, apr: 9, min_payment: 5000, due_day: 25, notes: null, created_at: "2026-01-01T00:00:00Z", ...p } as Debt);

test("pay cycle runs from the last payday to the next one", () => {
  const a = payCycle(25, today);
  assert.equal(d(a.start), "2026-11-25");
  assert.equal(d(a.next), "2026-12-25");
  const b = payCycle(1, today);
  assert.equal(d(b.start), "2026-12-01");
  assert.equal(d(b.next), "2027-01-01");
  const c = payCycle(18, today); // payday is today: new cycle starts today
  assert.equal(d(c.start), "2026-12-18");
  const e = payCycle(31, new Date(2026, 11, 5)); // short months clamp to the last day
  assert.equal(d(e.start), "2026-11-30");
  assert.equal(d(e.next), "2026-12-31");
});

test("safe to spend counts to payday and uses the usual pay from setup", () => {
  const s = safeToSpend({ transactions: [tx({ amount: 3000, transaction_date: "2026-12-10" }), tx({ amount: 999, transaction_date: "2026-11-20" })], recurring: [], debts: [], avgIncome: null, savingsPct: 20, paydayDay: 25, monthlyIncome: 30000 }, today)!;
  assert.equal(s.basis, "payday");
  assert.equal(s.nextPayday, "2026-12-25");
  assert.equal(s.spentSoFar, 3000); // the Nov 20 spend was in the previous cycle
  assert.equal(s.daysLeft, 7); // Dec 18..24
  assert.equal(s.left, 30000 - 3000 - 6000);
  assert.equal(s.perDay, 3000);
  assert.equal(s.status, "ok");
});

test("overspent shows how much to cut per day", () => {
  const s = safeToSpend({ transactions: [tx({ amount: 26000, transaction_date: "2026-12-01" })], recurring: [], debts: [], avgIncome: null, savingsPct: 20, paydayDay: 25, monthlyIncome: 30000 }, today)!;
  assert.equal(s.status, "over");
  assert.equal(s.left, -2000);
  assert.equal(s.perDay, 0);
  assert.equal(s.cutPerDay, Math.round((2000 / 7) * 100) / 100);
  const tight = safeToSpend({ transactions: [tx({ amount: 23500, transaction_date: "2026-12-01" })], recurring: [], debts: [], avgIncome: null, savingsPct: 20, paydayDay: 25, monthlyIncome: 30000 }, today)!;
  assert.equal(tight.status, "tight");
});

test("next bill picks the earliest of bills and EMIs", () => {
  const n = nextBill([rec({ description: "Rent", amount: 12000, next_due_date: "2026-12-22" }), rec({ type: "income", next_due_date: "2026-12-19" })], [debt({ due_day: 20 })], today)!;
  assert.deepEqual(n, { name: "Car EMI", amount: 5000, date: "2026-12-20" });
  assert.equal(nextBill([], [], today), null);
});

test("receipt text gives merchant, total and date", () => {
  const text = `FRESH MART SUPERSTORE\nGSTIN 29ABCDE1234F1Z5\nDate: 14/12/2026  10:42\nMilk 2x  56.00\nBread  45.00\nSubtotal  101.00\nCGST 2.5%  2.53\nSGST 2.5%  2.53\nTOTAL  ₹106.06\nCash  200.00\nChange  93.94`;
  const r = parseReceiptText(text, today);
  assert.equal(r.total, 106.06);
  assert.equal(r.date, "2026-12-14");
  assert.match(r.merchant ?? "", /fresh mart/i);
  const blank = parseReceiptText("", today);
  assert.equal(blank.total, null);
});

test("morning check-in says what's safe today and the next bill", () => {
  const m = checkinMessage({ currency: "INR", payday_day: 25, monthly_income: "30000", split_savings: 20, transactions: [{ type: "expense", amount: 3000, transaction_date: "2026-12-10" }], recurring: [rec({ description: "Rent", amount: 12000, next_due_date: "2027-01-01" })], debts: [] }, today)!;
  assert.match(m.body, /safe to spend today/);
  assert.match(m.body, /3,000/);
  assert.match(m.body, /Rent/);
  const over = checkinMessage({ currency: "INR", payday_day: 25, monthly_income: 30000, split_savings: 20, transactions: [{ type: "expense", amount: 26000, transaction_date: "2026-12-01" }], recurring: [], debts: [debt({ due_day: 19 })] }, today)!;
  assert.match(over.title, /over/i);
  assert.match(over.body, /Cut about/);
  assert.match(over.body, /Car EMI .* is due tomorrow/);
  assert.equal(checkinMessage({ currency: "INR", payday_day: null, monthly_income: null, split_savings: 20, transactions: [], recurring: [], debts: [] }, today), null);
});

test("pay schedules: weekly, every 2 weeks, twice a month", () => {
  // 2026-12-18 is a Friday
  const w = payCycle({ frequency: "weekly", weekday: 1 }, today); // Mondays
  assert.equal(d(w.start), "2026-12-14");
  assert.equal(d(w.next), "2026-12-21");
  const wToday = payCycle({ frequency: "weekly", weekday: 5 }, today);
  assert.equal(d(wToday.start), "2026-12-18");
  const bw = payCycle({ frequency: "biweekly", anchor: "2026-11-06" }, today);
  assert.equal(d(bw.start), "2026-12-18");
  assert.equal(d(bw.next), "2027-01-01");
  const bwFuture = payCycle({ frequency: "biweekly", anchor: "2027-01-08" }, today); // a future date still works
  assert.equal(d(bwFuture.start), "2026-12-11");
  const tm = payCycle({ frequency: "twice_monthly", day: 15, day2: 31 }, today);
  assert.equal(d(tm.start), "2026-12-15");
  assert.equal(d(tm.next), "2026-12-31");
  const tmEarly = payCycle({ frequency: "twice_monthly", day: 15, day2: 31 }, new Date(2026, 1, 3)); // Feb: last day is the 28th
  assert.equal(d(tmEarly.start), "2026-01-31");
  assert.equal(d(tmEarly.next), "2026-02-15");
  const tm2 = payCycle({ frequency: "twice_monthly", day: 1, day2: 15 }, new Date(2026, 11, 31));
  assert.equal(d(tm2.start), "2026-12-15");
  assert.equal(d(tm2.next), "2027-01-01");
});

test("weekly pay splits the monthly figure per payday", () => {
  const monthly = 5000 * 52 / 12;
  const s = safeToSpend({ transactions: [tx({ amount: 1000, transaction_date: "2026-12-15" })], recurring: [], debts: [], avgIncome: null, savingsPct: 20, pay: { frequency: "weekly", weekday: 1 }, monthlyIncome: monthly }, today)!;
  assert.equal(s.expectedIncome, 5000);
  assert.equal(s.daysLeft, 3); // Fri, Sat, Sun
  assert.equal(s.left, 5000 - 1000 - 1000);
  assert.equal(s.nextPayday, "2026-12-21");
});

test("schedule from settings needs the right fields", () => {
  assert.equal(scheduleFromSettings({ pay_frequency: "weekly", pay_weekday: null }), null);
  assert.deepEqual(scheduleFromSettings({ pay_frequency: "weekly", pay_weekday: 0 }), { frequency: "weekly", weekday: 0 });
  assert.equal(scheduleFromSettings({ pay_frequency: "twice_monthly", payday_day: 15 }), null);
  assert.deepEqual(scheduleFromSettings({ payday_day: 7 }), { frequency: "monthly", day: 7 });
});
