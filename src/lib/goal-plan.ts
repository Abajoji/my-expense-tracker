/** Understands "I want to save 50000 in 2 years"-style questions and builds a savings plan. */
import { addMonths, differenceInCalendarMonths, endOfMonth, format, parseISO, isValid } from "date-fns";
import type { SavingsTrend } from "./forecast";
import { cents } from "./format";

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** Finds a money amount like 50000, 50,000, 50k, 5 lakh, 1.2 million, ₹50,000. Ignores years like 2027. */
export function parseAmount(q: string): number | null {
  const s = q.toLowerCase().replace(/[₹$€£]/g, " ");
  const re = /(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakh|lakhs|lac|lacs|crore|crores|cr|m|mn|million)?\b/g;
  let best: number | null = null;
  for (const m of s.matchAll(re)) {
    const n = Number(m[1].replace(/,/g, ""));
    if (!Number.isFinite(n) || n <= 0) continue;
    const unit = m[2] ?? "";
    const mult = /^k|thousand/.test(unit) ? 1e3 : /^la/.test(unit) ? 1e5 : /^cr/.test(unit) ? 1e7 : /^m/.test(unit) ? 1e6 : 1;
    const v = n * mult;
    const after = s.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 8);
    if (mult === 1 && Number.isInteger(n) && n >= 1900 && n <= 2100 && !/,/.test(m[1])) continue; // a year
    if (mult === 1 && /^\s*(month|months|year|years|yr|yrs|week|weeks|day|days)\b/.test(after)) continue; // a duration
    if (best === null || v > best) best = v;
  }
  return best === null ? null : cents(best);
}

/** Finds a deadline: "in 18 months", "in 2 years", "by december 2027", "by 2028". */
export function parseDeadline(q: string, today: Date): Date | null {
  const s = q.toLowerCase();
  const rel = s.match(/(?:in|within|over|next)\s+(\d+(?:\.\d+)?)\s*(month|months|mo|year|years|yr|yrs)\b/);
  if (rel) {
    const n = Number(rel[1]);
    const months = /^y/.test(rel[2]) ? Math.round(n * 12) : Math.round(n);
    if (months > 0 && months <= 600) return endOfMonth(addMonths(today, months));
  }
  const by = s.match(/by\s+(?:the\s+end\s+of\s+)?([a-z]+)?\s*(\d{4})\b/);
  if (by) {
    const y = Number(by[2]);
    const mi = by[1] ? MONTHS.findIndex((m) => by[1].startsWith(m.slice(0, 3))) : 11;
    const d = endOfMonth(new Date(y, mi < 0 ? 11 : mi, 1));
    if (isValid(d) && d > today) return d;
  }
  return null;
}

export function isGoalPlanQuestion(q: string) {
  return /(target|goal|save|saving|build|reach|accumulate|collect|plan|want|need|corpus|fund)/.test(q) && parseAmount(q) !== null && !/(spent|spend|spending|cost|paid)/.test(q);
}

export interface GoalPlan {
  target: number;
  pace: number | null; // current average monthly savings
  monthsAtPace: number | null;
  etaAtPace: string | null;
  deadline: string | null;
  neededPerMonth: number | null;
  options: { months: number; perMonth: number; date: string }[];
}

export function planGoal(target: number, trend: SavingsTrend, today: Date, deadline: Date | null): GoalPlan {
  const pace = trend.current ? trend.current.avgNet : null;
  const monthsAtPace = pace && pace > 0 ? Math.ceil(target / pace) : null;
  const neededPerMonth = deadline ? cents(target / Math.max(1, differenceInCalendarMonths(deadline, today))) : null;
  return {
    target,
    pace,
    monthsAtPace,
    etaAtPace: monthsAtPace ? format(addMonths(today, monthsAtPace), "MMMM yyyy") : null,
    deadline: deadline ? format(deadline, "yyyy-MM-dd") : null,
    neededPerMonth,
    options: [12, 24, 36].map((months) => ({ months, perMonth: cents(target / months), date: format(endOfMonth(addMonths(today, months)), "yyyy-MM-dd") })),
  };
}

export const prettyDate = (isoDate: string) => format(parseISO(isoDate), "MMMM yyyy");
