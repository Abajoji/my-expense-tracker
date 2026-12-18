import { differenceInCalendarDays, format, parseISO } from "date-fns";
import type { Debt, RecurringTransaction, Transaction } from "@/lib/types";
import { savingsTrend } from "@/lib/forecast";
import { formatMoney } from "@/lib/format";
import { nextBill, safeToSpend, scheduleFromSettings } from "@/lib/money-plan";

export interface CheckinData {
  currency: string | null;
  payday_day: number | null;
  pay_frequency?: string | null;
  payday_day2?: number | null;
  pay_weekday?: number | null;
  pay_anchor?: string | null;
  monthly_income: number | string | null;
  split_savings: number | null;
  transactions: Pick<Transaction, "type" | "amount" | "transaction_date">[];
  recurring: Pick<RecurringTransaction, "is_active" | "type" | "amount" | "next_due_date" | "frequency" | "end_date" | "description">[];
  debts: Debt[];
}

function when(dateISO: string, today: Date) {
  const n = differenceInCalendarDays(parseISO(dateISO), today);
  if (n < 0) return "is overdue";
  if (n === 0) return "is due today";
  if (n === 1) return "is due tomorrow";
  if (n < 7) return `is due ${format(parseISO(dateISO), "EEEE")}`;
  return `is due ${format(parseISO(dateISO), "d MMM")}`;
}

/** The morning check-in message: what is safe to spend today and the next bill. Null when there's nothing useful to say. */
export function checkinMessage(data: CheckinData, today: Date): { title: string; body: string } | null {
  const money = (n: number) => formatMoney(n, data.currency || "INR");
  const txs = data.transactions.map((t) => ({ ...t, category_id: null })) as unknown as Transaction[];
  const trend = savingsTrend(txs, [], today);
  const safe = safeToSpend({
    transactions: data.transactions,
    recurring: data.recurring,
    debts: data.debts,
    avgIncome: trend.current?.avgIncome ?? null,
    savingsPct: data.split_savings ?? 20,
    pay: scheduleFromSettings(data),
    monthlyIncome: data.monthly_income != null ? Number(data.monthly_income) : null,
  }, today);
  const bill = nextBill(data.recurring, data.debts, today);
  const parts: string[] = [];
  let title = "Good morning";
  if (safe) {
    if (safe.status === "over") {
      title = "Heads up: over budget";
      parts.push(`Cut about ${money(safe.cutPerDay)} a day to keep your savings.`);
    } else {
      parts.push(`${money(Math.max(0, safe.perDay))} safe to spend today.`);
    }
  }
  if (bill && differenceInCalendarDays(parseISO(bill.date), today) <= 14) {
    parts.push(`${bill.name} (${money(bill.amount)}) ${when(bill.date, today)}.`);
  }
  if (parts.length === 0) return null;
  return { title, body: parts.join(" ") };
}
