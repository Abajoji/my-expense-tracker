import { addMonths, format, parseISO, startOfMonth, subMonths } from "date-fns";
import type { Category, Transaction } from "./types";
import { cents } from "./format";

export interface MonthNet {
  key: string; // yyyy-MM
  income: number;
  expense: number;
  net: number;
  byCat: Map<string, number>; // expense per category id ("" = uncategorized)
}

export interface Driver {
  name: string;
  color: string;
  /** Change in average monthly amount (positive = more spending / more income). */
  delta: number;
  kind: "expense" | "income";
  /** Effect on monthly savings (negative = slowed you down). */
  effect: number;
}

export interface Pace {
  months: string[]; // month keys used
  avgNet: number;
  avgIncome: number;
  avgExpense: number;
}

export interface SavingsTrend {
  enough: boolean;
  current: Pace | null;
  previous: Pace | null;
  newestMonth: string | null; // month that entered the window
  droppedMonth: string | null; // month that left it (rolling window) or null if comparing vs older average
  drivers: Driver[];
}

const WINDOW = 3;

/** Full calendar months before `today`'s month that contain data (from the first transaction onwards). */
function completeMonths(txs: Transaction[], today: Date): MonthNet[] {
  if (!txs.length) return [];
  const first = txs.reduce((m, t) => (t.transaction_date < m ? t.transaction_date : m), txs[0].transaction_date);
  const start = startOfMonth(parseISO(first));
  const end = startOfMonth(today); // exclusive
  const map = new Map<string, MonthNet>();
  for (let d = start; d < end; d = addMonths(d, 1)) {
    const key = format(d, "yyyy-MM");
    map.set(key, { key, income: 0, expense: 0, net: 0, byCat: new Map() });
  }
  for (const t of txs) {
    const m = map.get(t.transaction_date.slice(0, 7));
    if (!m) continue;
    const amt = Number(t.amount);
    if (t.type === "income") m.income += amt;
    else {
      m.expense += amt;
      const k = t.category_id ?? "";
      m.byCat.set(k, (m.byCat.get(k) ?? 0) + amt);
    }
  }
  return [...map.values()].map((m) => ({ ...m, income: cents(m.income), expense: cents(m.expense), net: cents(m.income - m.expense) }));
}

function pace(months: MonthNet[]): Pace {
  const n = months.length || 1;
  const inc = months.reduce((s, m) => s + m.income, 0) / n;
  const exp = months.reduce((s, m) => s + m.expense, 0) / n;
  return { months: months.map((m) => m.key), avgIncome: cents(inc), avgExpense: cents(exp), avgNet: cents(inc - exp) };
}

function avgByCat(months: MonthNet[]) {
  const out = new Map<string, number>();
  for (const m of months) for (const [k, v] of m.byCat) out.set(k, (out.get(k) ?? 0) + v);
  for (const [k, v] of out) out.set(k, v / (months.length || 1));
  return out;
}

/**
 * Savings pace = average monthly (income - expenses) over the last 3 complete months.
 * "What changed" compares it with the pace one month earlier, and splits the difference by category,
 * so the drivers add up exactly to the change in pace.
 */
export function savingsTrend(txs: Transaction[], categories: Category[], today = new Date()): SavingsTrend {
  const months = completeMonths(txs, today);
  if (months.length === 0) return { enough: false, current: null, previous: null, newestMonth: null, droppedMonth: null, drivers: [] };
  const curM = months.slice(-WINDOW);
  const current = pace(curM);
  if (months.length < 2) return { enough: true, current, previous: null, newestMonth: curM.at(-1)!.key, droppedMonth: null, drivers: [] };
  const prevM = months.slice(0, -1).slice(-WINDOW);
  const previous = pace(prevM);
  const cat = new Map(categories.map((c) => [c.id, c]));
  const a = avgByCat(curM);
  const b = avgByCat(prevM);
  const drivers: Driver[] = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const delta = cents((a.get(k) ?? 0) - (b.get(k) ?? 0));
    if (Math.abs(delta) < 0.01) continue;
    const c = k ? cat.get(k) : undefined;
    drivers.push({ name: c?.name ?? "Uncategorized", color: c?.color ?? "#94a3b8", delta, kind: "expense", effect: -delta });
  }
  const incDelta = cents(current.avgIncome - previous.avgIncome);
  if (Math.abs(incDelta) >= 0.01) drivers.push({ name: "Income", color: "var(--income)", delta: incDelta, kind: "income", effect: incDelta });
  drivers.sort((x, y) => Math.abs(y.effect) - Math.abs(x.effect));
  const rolling = months.length > WINDOW;
  return {
    enough: true,
    current,
    previous,
    newestMonth: curM.at(-1)!.key,
    droppedMonth: rolling ? months[months.length - 1 - WINDOW].key : null,
    drivers,
  };
}

export interface GoalForecast {
  status: "complete" | "no-data" | "not-saving" | "ok";
  monthsToGoal: number | null; // fractional months
  eta: Date | null;
  prevMonthsToGoal: number | null;
  prevEta: Date | null;
  /** Months late (+) or early (-) vs target date. */
  vsTarget: number | null;
  neededPerMonth: number | null; // to hit target date
}

export function goalForecast(
  goal: { target_amount: number; current_amount: number; target_date: string | null },
  trend: SavingsTrend,
  today = new Date(),
): GoalForecast {
  const remaining = Math.max(0, Number(goal.target_amount) - Number(goal.current_amount));
  let neededPerMonth: number | null = null;
  if (goal.target_date) {
    const t = parseISO(goal.target_date);
    const months = (t.getFullYear() - today.getFullYear()) * 12 + (t.getMonth() - today.getMonth()) + (t.getDate() - today.getDate()) / 30;
    neededPerMonth = cents(remaining / Math.max(1, months));
  }
  const base = { monthsToGoal: null, eta: null, prevMonthsToGoal: null, prevEta: null, vsTarget: null, neededPerMonth };
  if (remaining <= 0) return { status: "complete", ...base };
  if (!trend.enough || !trend.current) return { status: "no-data", ...base };
  const toEta = (m: number) => addMonths(today, Math.ceil(m));
  const prevMonths = trend.previous && trend.previous.avgNet > 0 ? remaining / trend.previous.avgNet : null;
  if (trend.current.avgNet <= 0)
    return { status: "not-saving", ...base, prevMonthsToGoal: prevMonths, prevEta: prevMonths ? toEta(prevMonths) : null };
  const m = remaining / trend.current.avgNet;
  const eta = toEta(m);
  let vsTarget: number | null = null;
  if (goal.target_date) {
    const t = parseISO(goal.target_date);
    vsTarget = (eta.getFullYear() - t.getFullYear()) * 12 + (eta.getMonth() - t.getMonth());
  }
  return { status: "ok", monthsToGoal: m, eta, prevMonthsToGoal: prevMonths, prevEta: prevMonths ? toEta(prevMonths) : null, vsTarget, neededPerMonth };
}

export function monthLabel(key: string) {
  return format(parseISO(key + "-01"), "MMM yyyy");
}

export function durationLabel(months: number) {
  if (months < 1) {
    const w = Math.max(1, Math.round(months * 4.35));
    return `${w} week${w === 1 ? "" : "s"}`;
  }
  const m = Math.round(months);
  if (m < 24) return `${m} month${m === 1 ? "" : "s"}`;
  const y = Math.floor(m / 12);
  const r = m % 12;
  return `${y} yr${y === 1 ? "" : "s"}${r ? ` ${r} mo` : ""}`;
}

export { subMonths };
