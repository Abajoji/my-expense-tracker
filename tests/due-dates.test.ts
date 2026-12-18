import { test } from "node:test";
import assert from "node:assert/strict";
import { dueInMonth, nextDue, calendarFeed, monthlyRule } from "../src/lib/due-dates";
import { debtSchema } from "../src/lib/validation";

const d = (p: object) => ({ due_day: 12, remind_days: 1, last_paid_on: null, created_at: "2026-01-01T00:00:00Z", min_payment: 12500, balance: 100000, ...p });

test("due day clamps to month end", () => {
  assert.equal(dueInMonth(31, new Date(2027, 1, 5)).getDate(), 28);
  assert.equal(dueInMonth(30, new Date(2026, 10, 5)).getDate(), 30);
  assert.equal(dueInMonth(12, new Date(2026, 11, 1)).getDate(), 12);
});

test("status: later, soon, today, overdue, paid", () => {
  assert.equal(nextDue(d({}), new Date(2026, 11, 5))!.status, "later");
  assert.equal(nextDue(d({}), new Date(2026, 11, 11))!.status, "soon");
  assert.equal(nextDue(d({}), new Date(2026, 11, 12))!.status, "today");
  const over = nextDue(d({}), new Date(2026, 11, 14))!;
  assert.equal(over.status, "overdue");
  assert.equal(over.daysLeft, -2);
  const paid = nextDue(d({ last_paid_on: "2026-12-12" }), new Date(2026, 11, 14))!;
  assert.equal(paid.dueISO, "2027-01-12");
  assert.equal(paid.status, "later");
  // paid early (after last month's due date) also counts for this month
  assert.equal(nextDue(d({ last_paid_on: "2026-12-02" }), new Date(2026, 11, 12))!.dueISO, "2027-01-12");
  // added after this month's due date: no false overdue
  assert.equal(nextDue(d({ created_at: "2026-12-14T10:00:00Z" }), new Date(2026, 11, 14))!.dueISO, "2027-01-12");
  assert.equal(nextDue(d({ due_day: null }), new Date()), null);
  assert.equal(nextDue(d({ balance: 0 }), new Date()), null);
});

test("calendar feed: monthly EMIs and recurring bills with 48h and 24h reminders", () => {
  const ics = calendarFeed({
    debts: [{ id: "x", name: "Car EMI, HDFC", due_day: 12, min_payment: 12500 }],
    bills: [{ id: "b", description: "Rent", amount: 20000, frequency: "monthly", next_due_date: "2027-01-05", end_date: null }, { id: "c", description: "Gym", amount: 900, frequency: "quarterly", next_due_date: "2027-02-01", end_date: "2027-12-31" }],
    money: (n) => `₹${n.toLocaleString("en-IN")}`, appUrl: "https://app.test",
  }, new Date(2026, 11, 18));
  assert.match(ics, /RRULE:FREQ=MONTHLY;BYMONTHDAY=12\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261112/);
  assert.match(ics, /SUMMARY:Car EMI\\, HDFC due \(₹12\\,500\)/);
  assert.match(ics, /TRIGGER:-P1DT15H/);
  assert.match(ics, /TRIGGER:-PT15H/);
  assert.match(ics, /UID:bill-b@my-expenses/);
  assert.match(ics, /RRULE:FREQ=MONTHLY;INTERVAL=3;UNTIL=20271231/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 3);
  assert.ok(ics.split("\r\n").every((l) => l.length <= 75));
  assert.equal(monthlyRule(31), "FREQ=MONTHLY;BYMONTHDAY=-1");
  assert.equal(monthlyRule(30), "FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1");
});

test("remind days validation", () => {
  const base = { name: "EMI", kind: "emi", balance: "100", apr: "9", min_payment: "10", due_day: "12", notes: "" };
  assert.equal(debtSchema.parse({ ...base, remind_days: "3" }).remind_days, 3);
  assert.equal(debtSchema.parse({ ...base, remind_days: "" }).remind_days, 1);
  assert.ok(!debtSchema.safeParse({ ...base, remind_days: "11" }).success);
});
