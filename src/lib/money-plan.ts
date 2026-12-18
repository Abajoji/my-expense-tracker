/**
 * Everyday planning maths, all from the user's own records: safe-to-spend, payday split,
 * subscription finder, side income, a "grow my money" plan and prepay-vs-invest.
 * Investment returns are assumptions for illustration, never promises.
 */
import { addDays, addMonths, differenceInCalendarDays, endOfMonth, format, parseISO, startOfDay, startOfMonth, subDays, subMonths } from "date-fns";
import type { Category, Debt, RecurringTransaction, Transaction } from "./types";
import { cents } from "./format";
import { dueInMonth, nextDue } from "./due-dates";
import { simulatePayoff } from "./payoff";
import { iso } from "./periods";

const NEEDS = /rent|emi|loan|credit card|card bill|grocer|utilit|electric|water|gas|insurance|health|medic|pharma|doctor|hospital|educat|school|tuition|fees|transport|fuel|petrol|diesel|commute|metro|bus|phone|mobile|internet|broadband|wifi|maintenance|tax/i;
export const isNeed = (name: string) => NEEDS.test(name);

const sumBy = (txs: Transaction[], type: "income" | "expense") => cents(txs.filter((t) => t.type === type).reduce((s, t) => s + Number(t.amount), 0));

/* ---------------- Safe to spend today ---------------- */

export interface SafeToSpend {
  expectedIncome: number;
  incomeIsEstimate: boolean;
  spentSoFar: number;
  billsLeft: number;
  emisLeft: number;
  savingsTarget: number;
  left: number;
  perDay: number;
  daysLeft: number;
  /** "payday" when counted to the user's next payday, else to month end. */
  basis: "payday" | "month";
  nextPayday: string | null;
  status: "over" | "tight" | "ok";
  /** When over: how much less to spend per day until payday to still keep the savings share. */
  cutPerDay: number;
}

function occurrencesLeft(r: Pick<RecurringTransaction, "next_due_date" | "frequency" | "end_date">, from: Date, to: Date) {
  let d = parseISO(r.next_due_date);
  let n = 0;
  const step = (x: Date) => r.frequency === "weekly" ? addDays(x, 7) : r.frequency === "biweekly" ? addDays(x, 14) : r.frequency === "quarterly" ? addMonths(x, 3) : r.frequency === "annually" ? addMonths(x, 12) : addMonths(x, 1);
  if (d < startOfDay(from)) { n++; d = step(d); } // overdue and not yet recorded: still to pay
  for (let i = 0; i < 60 && d <= to; i++) {
    if (d >= startOfDay(from) && (!r.end_date || iso(d) <= r.end_date)) n++;
    d = step(d);
  }
  return n;
}

export type PayFrequency = "monthly" | "twice_monthly" | "biweekly" | "weekly";
export const PAY_FREQUENCY_LABELS: Record<PayFrequency, string> = { monthly: "Once a month", twice_monthly: "Twice a month", biweekly: "Every 2 weeks", weekly: "Every week" };
/** Paydays per month on average, to turn "pay each payday" into a monthly figure and back. */
export const PAYS_PER_MONTH: Record<PayFrequency, number> = { monthly: 1, twice_monthly: 2, biweekly: 26 / 12, weekly: 52 / 12 };
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** monthly: `day`; twice_monthly: `day` and `day2` (31 = last day); weekly: `weekday` (0 = Sunday); biweekly: `anchor`, any past payday. */
export interface PaySchedule { frequency: PayFrequency; day?: number | null; day2?: number | null; weekday?: number | null; anchor?: string | null }

/** The schedule saved in settings, or null if it isn't complete enough to use. */
export function scheduleFromSettings(s: { pay_frequency?: string | null; payday_day?: number | null; payday_day2?: number | null; pay_weekday?: number | null; pay_anchor?: string | null }): PaySchedule | null {
  const f = (s.pay_frequency || "monthly") as PayFrequency;
  if (f === "weekly") return s.pay_weekday != null ? { frequency: f, weekday: s.pay_weekday } : null;
  if (f === "biweekly") return s.pay_anchor ? { frequency: f, anchor: s.pay_anchor } : null;
  if (f === "twice_monthly") return s.payday_day && s.payday_day2 ? { frequency: f, day: s.payday_day, day2: s.payday_day2 } : null;
  return s.payday_day ? { frequency: "monthly", day: s.payday_day } : null;
}

/** The pay cycle containing `today`: from the last payday (today counts) up to the day before the next one. */
export function payCycle(schedule: PaySchedule | number, today: Date) {
  const sc: PaySchedule = typeof schedule === "number" ? { frequency: "monthly", day: schedule } : schedule;
  const t = startOfDay(today);
  if (sc.frequency === "weekly") {
    const start = subDays(t, (t.getDay() - (sc.weekday ?? 0) + 7) % 7);
    return { start, next: addDays(start, 7) };
  }
  if (sc.frequency === "biweekly") {
    const a = startOfDay(parseISO(sc.anchor!));
    const start = addDays(a, Math.floor(differenceInCalendarDays(t, a) / 14) * 14);
    return { start, next: addDays(start, 14) };
  }
  const days = sc.frequency === "twice_monthly" ? [sc.day!, sc.day2!] : [sc.day!];
  const dates = [-1, 0, 1].flatMap((m) => days.map((d) => dueInMonth(d, addMonths(t, m)))).sort((x, y) => x.getTime() - y.getTime());
  const start = [...dates].reverse().find((x) => x <= t)!;
  const next = dates.find((x) => x > start)!;
  return { start, next };
}

type SafeInput = {
  transactions: Pick<Transaction, "type" | "amount" | "transaction_date">[];
  recurring: Pick<RecurringTransaction, "is_active" | "type" | "amount" | "next_due_date" | "frequency" | "end_date">[];
  debts: Debt[];
  avgIncome: number | null;
  savingsPct: number;
  /** A full pay schedule, or just a monthly payday (day of month). */
  pay?: PaySchedule | null;
  paydayDay?: number | null;
  /** Usual pay per month; split per payday for other schedules. */
  monthlyIncome?: number | null;
};

export function safeToSpend(input: SafeInput, today = new Date()): SafeToSpend | null {
  const t = startOfDay(today);
  const sched: PaySchedule | null = input.pay ?? (input.paydayDay ? { frequency: "monthly", day: input.paydayDay } : null);
  const cycle = sched ? payCycle(sched, t) : null;
  const perPay = sched ? PAYS_PER_MONTH[sched.frequency] : 1;
  const start = cycle ? cycle.start : startOfMonth(t);
  const end = cycle ? subDays(cycle.next, 1) : endOfMonth(t);
  const from = iso(start);
  const to = iso(end);
  const inCycle = input.transactions.filter((x) => x.transaction_date >= from && x.transaction_date <= to);
  const incomeSoFar = sumBy(inCycle as Transaction[], "income");
  const usual = cents((input.avgIncome && input.avgIncome > 0 ? input.avgIncome : input.monthlyIncome ?? 0) / perPay);
  const expectedIncome = Math.max(incomeSoFar, usual);
  if (expectedIncome <= 0) return null;
  const spentSoFar = sumBy(inCycle as Transaction[], "expense");
  const billsLeft = cents(input.recurring.filter((r) => r.is_active && r.type === "expense").reduce((s, r) => s + occurrencesLeft(r, t, end) * Number(r.amount), 0));
  const emisLeft = cents(input.debts.reduce((s, d) => {
    const info = nextDue(d, t);
    return info && info.due <= end ? s + Number(d.min_payment) : s;
  }, 0));
  const savingsTarget = cents((expectedIncome * input.savingsPct) / 100);
  const left = cents(expectedIncome - spentSoFar - billsLeft - emisLeft - savingsTarget);
  const daysLeft = differenceInCalendarDays(end, t) + 1;
  const perDay = cents(Math.max(0, left) / daysLeft);
  const cycleDays = differenceInCalendarDays(end, start) + 1;
  const status = left < 0 ? "over" : perDay < (expectedIncome / cycleDays) * 0.1 ? "tight" : "ok";
  return {
    expectedIncome, incomeIsEstimate: incomeSoFar < usual, spentSoFar, billsLeft, emisLeft, savingsTarget, left, perDay, daysLeft,
    basis: cycle ? "payday" : "month", nextPayday: cycle ? iso(cycle.next) : null, status, cutPerDay: left < 0 ? cents(-left / daysLeft) : 0,
  };
}

/** The next bill or EMI to pay (recurring expenses and debts with a due day). */
export function nextBill(recurring: Pick<RecurringTransaction, "is_active" | "type" | "amount" | "next_due_date" | "description">[], debts: Debt[], today = new Date()) {
  const items = [
    ...recurring.filter((r) => r.is_active && r.type === "expense").map((r) => ({ name: r.description, amount: Number(r.amount), date: r.next_due_date })),
    ...debts.map((d) => ({ d, info: nextDue(d, today) })).filter((x) => x.info).map((x) => ({ name: x.d.name, amount: Number(x.d.min_payment), date: x.info!.dueISO })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return items[0] ?? null;
}

/* ---------------- Payday split ---------------- */

export interface SplitRow { key: "needs" | "wants" | "savings"; label: string; pct: number; plan: number; actual: number }

/** Plan vs actual for a month: needs (rent, EMIs, bills, groceries…), wants (everything else), savings (what's left). */
export function paydaySplit(transactions: Transaction[], categories: Category[], month: Date, pcts: { needs: number; wants: number; savings: number }, incomeOverride?: number | null) {
  const from = iso(startOfMonth(month));
  const to = iso(endOfMonth(month));
  const tx = transactions.filter((t) => t.transaction_date >= from && t.transaction_date <= to);
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  const income = incomeOverride ?? sumBy(tx, "income");
  let needs = 0, wants = 0;
  const needCats = new Set<string>();
  for (const t of tx) {
    if (t.type !== "expense") continue;
    const name = (t.category_id && cat.get(t.category_id)) || "";
    if (name && isNeed(name)) { needs += Number(t.amount); needCats.add(name); } else wants += Number(t.amount);
  }
  const saved = income - needs - wants;
  const rows: SplitRow[] = [
    { key: "needs", label: "Needs (rent, EMIs, bills, groceries)", pct: pcts.needs, plan: cents((income * pcts.needs) / 100), actual: cents(needs) },
    { key: "wants", label: "Wants (eating out, shopping, fun)", pct: pcts.wants, plan: cents((income * pcts.wants) / 100), actual: cents(wants) },
    { key: "savings", label: "Savings & investing", pct: pcts.savings, plan: cents((income * pcts.savings) / 100), actual: cents(saved) },
  ];
  return { month: format(month, "MMMM yyyy"), income: cents(income), rows, needCategories: [...needCats] };
}

/* ---------------- Subscription finder ---------------- */

export interface FoundSubscription {
  key: string;
  name: string;
  every: "week" | "month" | "quarter" | "year";
  amount: number;
  monthly: number;
  yearly: number;
  lastDate: string;
  count: number;
  categoryId: string | null;
}

const norm = (s: string) => s.toLowerCase().replace(/[0-9#*_./\\-]+/g, " ").replace(/[^\p{L}\s&]/gu, "").replace(/\s+/g, " ").trim();
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Repeating charges with the same description and a similar amount that aren't set up as recurring yet. */
export function findSubscriptions(transactions: Transaction[], recurring: RecurringTransaction[], today = new Date()): FoundSubscription[] {
  const since = iso(subMonths(today, 13));
  const known = new Set(recurring.map((r) => norm(r.description)));
  const groups = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (t.type !== "expense" || t.transaction_date < since || t.recurring_id) continue;
    const k = norm(t.description);
    if (k.length < 3 || known.has(k)) continue;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const out: FoundSubscription[] = [];
  for (const [k, list] of groups) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => a.transaction_date.localeCompare(b.transaction_date));
    const amounts = sorted.map((t) => Number(t.amount));
    const mid = median(amounts);
    if (mid <= 0 || amounts.some((a) => Math.abs(a - mid) / mid > 0.15)) continue;
    const gaps = sorted.slice(1).map((t, i) => differenceInCalendarDays(parseISO(t.transaction_date), parseISO(sorted[i].transaction_date)));
    const g = median(gaps);
    const every = g >= 6 && g <= 8 ? "week" : g >= 26 && g <= 35 ? "month" : g >= 85 && g <= 95 ? "quarter" : g >= 350 && g <= 380 ? "year" : null;
    if (!every) continue;
    const last = sorted[sorted.length - 1];
    const intervalDays = { week: 7, month: 30, quarter: 91, year: 365 }[every];
    if (differenceInCalendarDays(today, parseISO(last.transaction_date)) > intervalDays * 2 + 5) continue; // seems to have stopped
    if (every === "week" ? sorted.length < 3 : false) continue;
    const monthly = every === "week" ? (mid * 52) / 12 : every === "month" ? mid : every === "quarter" ? mid / 3 : mid / 12;
    out.push({ key: k, name: last.description, every, amount: cents(mid), monthly: cents(monthly), yearly: cents(monthly * 12), lastDate: last.transaction_date, count: sorted.length, categoryId: last.category_id });
  }
  return out.sort((a, b) => b.monthly - a.monthly);
}

/* ---------------- Side income ---------------- */

export function sideIncome(transactions: Transaction[], categories: Category[], today = new Date(), months = 6) {
  const from = iso(startOfMonth(subMonths(today, months - 1)));
  const inc = transactions.filter((t) => t.type === "income" && t.transaction_date >= from);
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  const byCat = new Map<string, number>();
  for (const t of inc) byCat.set(t.category_id ?? "", (byCat.get(t.category_id ?? "") ?? 0) + Number(t.amount));
  if (!byCat.size) return null;
  const ranked = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
  const salary = ranked.find(([k]) => /salary|wage|pay ?check|stipend/i.test(cat.get(k) ?? ""));
  const mainKey = (salary ?? ranked[0])[0];
  const name = (k: string) => (k && cat.get(k)) || "Uncategorized income";
  const series = Array.from({ length: months }, (_, i) => {
    const m = subMonths(today, months - 1 - i);
    const key = format(m, "yyyy-MM");
    const side = inc.filter((t) => t.transaction_date.startsWith(key) && (t.category_id ?? "") !== mainKey).reduce((s, t) => s + Number(t.amount), 0);
    const main = inc.filter((t) => t.transaction_date.startsWith(key) && (t.category_id ?? "") === mainKey).reduce((s, t) => s + Number(t.amount), 0);
    return { month: format(m, "MMM"), side: cents(side), main: cents(main) };
  });
  const sideTotal = cents(series.reduce((s, x) => s + x.side, 0));
  const total = cents(series.reduce((s, x) => s + x.side + x.main, 0));
  return {
    main: name(mainKey),
    sources: ranked.filter(([k]) => k !== mainKey).map(([k, v]) => ({ name: name(k), total: cents(v) })),
    series,
    thisMonth: series[series.length - 1].side,
    sideTotal,
    sharePct: total > 0 ? Math.round((sideTotal / total) * 100) : 0,
  };
}

/* ---------------- Grow my money ---------------- */

export type Risk = "low" | "medium" | "high";

/** Illustrative long-run yearly returns before tax. Real returns vary and can be negative. */
export const ASSUMED_RETURNS = { equity: 11, debt: 7, gold: 8 } as const;

export function allocation(risk: Risk, years: number) {
  const base = risk === "high" ? { equity: 70, debt: 20, gold: 10 } : risk === "medium" ? { equity: 50, debt: 35, gold: 15 } : { equity: 20, debt: 65, gold: 15 };
  if (years < 3) return { equity: 10, debt: 80, gold: 10 }; // short horizon: keep it safe whatever the risk comfort
  if (years < 5 && base.equity > 40) return { equity: 40, debt: 45, gold: 15 };
  return base;
}

export const blendedReturn = (a: { equity: number; debt: number; gold: number }) => (a.equity * ASSUMED_RETURNS.equity + a.debt * ASSUMED_RETURNS.debt + a.gold * ASSUMED_RETURNS.gold) / 100;

/** Future value of investing `monthly` at the start of each month for `months` at `annual` % a year. */
export function sipValue(monthly: number, months: number, annual: number) {
  const r = annual / 1200;
  if (r === 0) return cents(monthly * months);
  return cents(monthly * ((Math.pow(1 + r, months) - 1) / r) * (1 + r));
}

export interface GrowStep { title: string; detail: string; done: boolean }

export function growPlan(input: { avgIncome: number | null; avgExpense: number | null; cashSavings: number | null; debts: Debt[]; risk: Risk; years: number }) {
  const surplus = input.avgIncome !== null && input.avgExpense !== null ? cents(input.avgIncome - input.avgExpense) : null;
  const emergencyTarget = input.avgExpense ? cents(input.avgExpense * 6) : null;
  const emergencyGap = emergencyTarget !== null && input.cashSavings !== null ? cents(Math.max(0, emergencyTarget - input.cashSavings)) : null;
  const costly = input.debts.filter((d) => d.balance > 0 && d.apr >= 12).sort((a, b) => b.apr - a.apr);
  const monthly = surplus && surplus > 0 ? surplus : 0;
  // While the emergency fund isn't full, half of the surplus goes there first.
  const toEmergency = emergencyGap && emergencyGap > 0 ? cents(Math.min(emergencyGap, monthly / 2)) : 0;
  const toDebt = costly.length ? cents((monthly - toEmergency) / 2) : 0;
  const toInvest = cents(Math.max(0, monthly - toEmergency - toDebt));
  const mix = allocation(input.risk, input.years);
  const rate = blendedReturn(mix);
  const horizons = [...new Set([1, 3, 5, 10, input.years])].filter((y) => y >= 1 && y <= 40).sort((a, b) => a - b);
  return {
    surplus,
    emergencyTarget,
    emergencyGap,
    costlyDebts: costly.map((d) => ({ name: d.name, apr: d.apr, balance: d.balance })),
    monthly: { toEmergency, toDebt, toInvest },
    mix,
    rate,
    split: { equity: cents((toInvest * mix.equity) / 100), debt: cents((toInvest * mix.debt) / 100), gold: cents((toInvest * mix.gold) / 100) },
    projections: horizons.map((y) => ({ years: y, invested: cents(toInvest * 12 * y), value: sipValue(toInvest, y * 12, rate), lowValue: sipValue(toInvest, y * 12, Math.max(0, rate - 3)) })),
  };
}

/* ---------------- Prepay EMI vs invest ---------------- */

export function prepayVsInvest(debt: Pick<Debt, "id" | "name" | "balance" | "apr" | "min_payment">, extra: number, investReturn: number) {
  const base = simulatePayoff([debt], 0, "avalanche", true);
  const fast = simulatePayoff([debt], extra, "avalanche", true);
  if (fast.months === null) return { cleared: false as const };
  if (base.months === null) {
    return { cleared: true as const, baseMonths: null, fastMonths: fast.months, interestSaved: null, prepayWealth: null, investWealth: null, better: "prepay" as const };
  }
  const horizon = base.months;
  // Prepay: extra goes to the loan; once it's cleared, the whole EMI + extra is invested until the original end date.
  const freed = Number(debt.min_payment) + extra;
  const prepayWealth = sipValue(freed, horizon - fast.months, investReturn);
  // Invest: pay only the EMI and invest the extra every month until the original end date.
  const investWealth = sipValue(extra, horizon, investReturn);
  return {
    cleared: true as const,
    baseMonths: base.months,
    fastMonths: fast.months,
    interestSaved: cents(base.totalInterest - fast.totalInterest),
    prepayWealth,
    investWealth,
    better: prepayWealth >= investWealth ? ("prepay" as const) : ("invest" as const),
  };
}

/* ---------------- Tax-saver reminder (India) ---------------- */

/** Days left to 31 March (end of the Indian tax year) and whether to highlight the reminder (Jan–Mar). */
export function taxDeadline(today = new Date()) {
  const y = today.getMonth() <= 2 ? today.getFullYear() : today.getFullYear() + 1;
  const deadline = new Date(y, 2, 31);
  return { deadline: format(deadline, "d MMMM yyyy"), daysLeft: differenceInCalendarDays(deadline, today), urgent: today.getMonth() <= 2, taxYear: `${y - 1}-${String(y).slice(2)}` };
}
