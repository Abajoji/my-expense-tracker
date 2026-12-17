import {
  endOfMonth, endOfWeek, endOfYear, format, startOfMonth, startOfWeek, startOfYear, subMonths,
  startOfQuarter, endOfQuarter, parseISO,
} from "date-fns";

export type PeriodKey = "today" | "week" | "month" | "last_month" | "year" | "custom";

export const PERIOD_LABELS: Record<PeriodKey, string> = {
  today: "Today",
  week: "This week",
  month: "This month",
  last_month: "Last month",
  year: "This year",
  custom: "Custom",
};

export interface DateRange {
  from: string; // yyyy-MM-dd inclusive
  to: string; // yyyy-MM-dd inclusive
}

export const iso = (d: Date) => format(d, "yyyy-MM-dd");
export const todayISO = () => iso(new Date());

export function rangeFor(key: PeriodKey, custom?: DateRange, now = new Date()): DateRange {
  switch (key) {
    case "today":
      return { from: iso(now), to: iso(now) };
    case "week":
      return { from: iso(startOfWeek(now, { weekStartsOn: 1 })), to: iso(endOfWeek(now, { weekStartsOn: 1 })) };
    case "month":
      return { from: iso(startOfMonth(now)), to: iso(endOfMonth(now)) };
    case "last_month": {
      const lm = subMonths(now, 1);
      return { from: iso(startOfMonth(lm)), to: iso(endOfMonth(lm)) };
    }
    case "year":
      return { from: iso(startOfYear(now)), to: iso(endOfYear(now)) };
    case "custom":
      return custom ?? { from: iso(startOfMonth(now)), to: iso(endOfMonth(now)) };
  }
}

export function monthRange(year: number, monthIndex: number): DateRange {
  const d = new Date(year, monthIndex, 1);
  return { from: iso(startOfMonth(d)), to: iso(endOfMonth(d)) };
}

export function quarterRange(year: number, quarter: number): DateRange {
  const d = new Date(year, (quarter - 1) * 3, 1);
  return { from: iso(startOfQuarter(d)), to: iso(endOfQuarter(d)) };
}

export function yearRange(year: number): DateRange {
  const d = new Date(year, 0, 1);
  return { from: iso(startOfYear(d)), to: iso(endOfYear(d)) };
}

export function monthsBetween(range: DateRange): string[] {
  const out: string[] = [];
  const start = parseISO(range.from);
  const end = parseISO(range.to);
  let cur = new Date(start.getFullYear(), start.getMonth(), 1);
  while (cur <= end) {
    out.push(format(cur, "yyyy-MM"));
    cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
  }
  return out;
}
