/**
 * EMI / card / loan due dates. Mirrors public.due_push_jobs() in the database so the in-app banner
 * and the phone notification agree. A due day past the month's end (e.g. 31) falls on the last day.
 */
import { addDays, addMonths, differenceInCalendarDays, endOfMonth, format, parseISO, startOfDay, subMonths } from "date-fns";
import type { Debt } from "./types";

export function dueInMonth(dueDay: number, d: Date): Date {
  const last = endOfMonth(d).getDate();
  return new Date(d.getFullYear(), d.getMonth(), Math.min(dueDay, last));
}

export type DueStatus = "overdue" | "today" | "soon" | "later";

export interface DueInfo {
  due: Date;
  dueISO: string;
  daysLeft: number; // negative = overdue
  status: DueStatus;
  amount: number;
}

/** Is the payment due on `due` already handled (marked paid this cycle, or the debt was added after it)? */
function handled(debt: Pick<Debt, "due_day" | "last_paid_on" | "created_at">, due: Date) {
  const prev = dueInMonth(debt.due_day!, subMonths(due, 1));
  if (debt.last_paid_on && parseISO(debt.last_paid_on) > prev) return true;
  if (debt.created_at && startOfDay(new Date(debt.created_at)) > due) return true;
  return false;
}

export function nextDue(debt: Pick<Debt, "due_day" | "last_paid_on" | "created_at" | "remind_days" | "min_payment" | "balance">, today = new Date()): DueInfo | null {
  if (!debt.due_day || Number(debt.balance) <= 0) return null;
  const t = startOfDay(today);
  let due = dueInMonth(debt.due_day, t);
  if (handled(debt, due)) due = dueInMonth(debt.due_day, addMonths(t, 1));
  const daysLeft = differenceInCalendarDays(due, t);
  const remind = debt.remind_days ?? 1;
  const status: DueStatus = daysLeft < 0 ? "overdue" : daysLeft === 0 ? "today" : daysLeft <= remind ? "soon" : "later";
  return { due, dueISO: format(due, "yyyy-MM-dd"), daysLeft, status, amount: Number(debt.min_payment) };
}

export function dueLabel(info: DueInfo) {
  if (info.status === "overdue") return `overdue by ${-info.daysLeft} day${info.daysLeft === -1 ? "" : "s"} (was due ${format(info.due, "d MMM")})`;
  if (info.status === "today") return "due today";
  if (info.daysLeft === 1) return "due tomorrow";
  return `due ${format(info.due, "d MMM")} (in ${info.daysLeft} days)`;
}

const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");

/** RFC 5545 line folding (max 75 octets per line; approximated by characters). */
const fold = (line: string) => (line.length <= 74 ? line : line.match(/.{1,74}/gu)!.join("\r\n "));

export interface FeedDebt { id: string; name: string; due_day: number; min_payment: number }
export interface FeedBill { id: string; description: string; amount: number; frequency: string; next_due_date: string; end_date: string | null }

/** RRULE for a monthly due day; 29-31 use "last matching day" so short months still get an event. */
export function monthlyRule(day: number) {
  if (day >= 31) return "FREQ=MONTHLY;BYMONTHDAY=-1";
  if (day >= 29) return `FREQ=MONTHLY;BYMONTHDAY=${Array.from({ length: day - 27 }, (_, i) => 28 + i).join(",")};BYSETPOS=-1`;
  return `FREQ=MONTHLY;BYMONTHDAY=${day}`;
}

function billRule(b: FeedBill) {
  const until = b.end_date ? `;UNTIL=${b.end_date.replace(/-/g, "")}` : "";
  const day = Number(b.next_due_date.slice(8, 10));
  switch (b.frequency) {
    case "weekly": return `FREQ=WEEKLY${until}`;
    case "biweekly": return `FREQ=WEEKLY;INTERVAL=2${until}`;
    case "quarterly": return `FREQ=MONTHLY;INTERVAL=3${until}`;
    case "annually": return `FREQ=YEARLY${until}`;
    default: return `${monthlyRule(day)}${until}`;
  }
}

/**
 * Subscribable calendar (Apple, Google, Outlook) with every EMI / card / loan due day and recurring
 * bill. Each event has reminders 48 h and 24 h before (9 AM two days and one day before). Google
 * Calendar ignores reminders inside subscribed calendars; there the calendar's own notification
 * setting applies.
 */
export function calendarFeed(input: { debts: FeedDebt[]; bills: FeedBill[]; money: (n: number) => string; appUrl: string }, today = new Date()): string {
  const stamp = format(today, "yyyyMMdd'T'HHmmss");
  const alarm = (trigger: string, text: string) => ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(text)}`, `TRIGGER:${trigger}`, "END:VALARM"];
  const event = (uid: string, start: Date, rule: string, title: string) => [
    "BEGIN:VEVENT",
    `UID:${uid}@my-expenses`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${format(start, "yyyyMMdd")}`,
    `DTEND;VALUE=DATE:${format(addDays(start, 1), "yyyyMMdd")}`,
    `RRULE:${rule}`,
    `SUMMARY:${esc(title)}`,
    `DESCRIPTION:${esc(`Payment reminder from My Expenses. Mark it paid at ${input.appUrl}/payoff`)}`,
    "TRANSP:TRANSPARENT",
    ...alarm("-P1DT15H", `${title} in 2 days`),
    ...alarm("-PT15H", `${title} tomorrow`),
    "END:VEVENT",
  ];
  const t = startOfDay(today);
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//My Expenses//Due dates//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:My Expenses – due dates", "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H",
    ...input.debts.flatMap((d) => {
      const first = dueInMonth(d.due_day, subMonths(t, 1)); // start last month so the series is stable
      const amount = Number(d.min_payment) > 0 ? ` (${input.money(Number(d.min_payment))})` : "";
      return event(`debt-${d.id}`, first, monthlyRule(d.due_day), `${d.name} due${amount}`);
    }),
    ...input.bills.map((b) => event(`bill-${b.id}`, parseISO(b.next_due_date), billRule(b), `${b.description} due (${input.money(Number(b.amount))})`)).flat(),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
