/**
 * Practice investing: pure calculations over pretend trades made at real published fund prices.
 * Nothing here moves money. Prices are NAVs (the price of one unit of a fund), in rupees.
 */
import { differenceInCalendarDays, format, parseISO, subYears } from "date-fns";
import { cents } from "./format";

export type FundClass = "equity" | "debt" | "gold";
export interface NavPoint { date: string; nav: number } // date is yyyy-MM-dd

export interface FundStats {
  yearReturnPct: number | null; // last 12 months
  worstFallPct: number | null; // biggest drop from a high to a later low, over `years`
  years: number;
  risk: "Low" | "Medium" | "High" | "Unknown";
}

export interface FundPrice {
  code: number;
  name: string;
  category: string;
  cls: FundClass;
  nav: number;
  navDate: string;
  stats: FundStats;
}

export interface PracticeTrade {
  id: string;
  kind: "invest" | "withdraw";
  scheme_code: number;
  scheme_name: string;
  amount: number;
  units: number;
  nav: number;
  nav_date: string;
  created_at: string;
}

/** One example fund per type, so the practice follows a real price. Not an endorsement of the fund. */
export const EXAMPLE_FUNDS: Record<FundClass, { code: number; title: string; what: string; why: string; risk: string }> = {
  equity: {
    code: 120716,
    title: "Shares of India's 50 biggest companies",
    what: "A Nifty 50 index fund. One purchase spreads your money over 50 large companies, so you don't have to pick stocks.",
    why: "The part meant to grow over many years.",
    risk: "It can drop a lot, sometimes for years. Only for money you won't need for 5+ years.",
  },
  debt: {
    code: 119125,
    title: "Steady, lower-risk fund",
    what: "A liquid fund. It lends to banks, companies and the government for a few weeks at a time.",
    why: "The calm part: it usually moves up a little each day and softens the falls elsewhere.",
    risk: "Falls are rare and small, but it isn't a bank deposit and isn't guaranteed. It may grow slower than prices rise.",
  },
  gold: {
    code: 119132,
    title: "Gold",
    what: "A gold fund. Its price follows the price of gold, with nothing to store or lose.",
    why: "Gold often (not always) holds up when shares fall.",
    risk: "It pays no interest and can go down for several years in a row.",
  },
};
export const CLASS_LABEL: Record<FundClass, string> = { equity: "Shares", debt: "Steady", gold: "Gold" };
export const CLASSES: FundClass[] = ["equity", "debt", "gold"];
export const STALE_DAYS = 7;

/** Prices come out on working days, so a gap over a week means the source stopped updating. */
export const isStale = (navDate: string, today: Date) => differenceInCalendarDays(today, parseISO(navDate)) > STALE_DAYS;

export function classify(category: string, name: string): FundClass {
  const s = `${category} ${name}`.toLowerCase();
  if (/\b(gold|silver)\b/.test(s)) return "gold";
  if (/\b(debt|liquid|money market|overnight|gilt|bond|duration|g-sec|gsec|sdl|income)\b/.test(s) && !/hybrid|equity savings/.test(s)) return "debt";
  return "equity";
}

const LOOKBACK_YEARS = 10;

/** Risk is measured from what the price really did, not from a label. Needs 3 years of prices. */
export function fundStats(points: NavPoint[]): FundStats {
  const all = points.filter((p) => p.nav > 0).sort((a, b) => a.date.localeCompare(b.date));
  if (all.length < 2) return { yearReturnPct: null, worstFallPct: null, years: 0, risk: "Unknown" };
  const last = all[all.length - 1];
  const from = format(subYears(parseISO(last.date), LOOKBACK_YEARS), "yyyy-MM-dd");
  const list = all.filter((p) => p.date >= from);
  let high = 0;
  let worst = 0;
  for (const p of list) {
    high = Math.max(high, p.nav);
    worst = Math.max(worst, 1 - p.nav / high);
  }
  const years = Math.round(differenceInCalendarDays(parseISO(last.date), parseISO(list[0].date)) / 365.25);
  const yearAgo = format(subYears(parseISO(last.date), 1), "yyyy-MM-dd");
  const base = all.findLast((p) => p.date <= yearAgo);
  const worstFallPct = Math.round(worst * 1000) / 10;
  const risk = years < 3 ? "Unknown" : worstFallPct < 5 ? "Low" : worstFallPct < 20 ? "Medium" : "High";
  return { yearReturnPct: base ? Math.round((last.nav / base.nav - 1) * 1000) / 10 : null, worstFallPct, years, risk };
}

export interface Holding {
  code: number;
  name: string;
  units: number;
  cost: number; // what the units still held cost (average cost)
  price: FundPrice | null;
  value: number | null; // null when there is no price: never guessed
  gain: number | null;
}

export function portfolio(trades: PracticeTrade[], prices: Record<number, FundPrice>) {
  const map = new Map<number, { name: string; units: number; cost: number }>();
  let putIn = 0;
  let takenOut = 0;
  for (const t of [...trades].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const h = map.get(t.scheme_code) ?? { name: t.scheme_name, units: 0, cost: 0 };
    if (t.kind === "invest") {
      h.units += t.units;
      h.cost += t.amount;
      putIn += t.amount;
    } else {
      const share = h.units > 0 ? Math.min(1, t.units / h.units) : 1;
      h.cost -= h.cost * share;
      h.units = Math.max(0, h.units - t.units);
      takenOut += t.amount;
    }
    if (h.units < 1e-6) { h.units = 0; h.cost = 0; }
    map.set(t.scheme_code, h);
  }
  const holdings: Holding[] = [...map.entries()].filter(([, h]) => h.units > 0).map(([code, h]) => {
    const price = prices[code] ?? null;
    const value = price ? cents(h.units * price.nav) : null;
    return { code, name: h.name, units: h.units, cost: cents(h.cost), price, value, gain: value === null ? null : cents(value - h.cost) };
  });
  const complete = holdings.every((h) => h.value !== null);
  const value = complete ? cents(holdings.reduce((s, h) => s + h.value!, 0)) : null;
  return { holdings, putIn: cents(putIn), takenOut: cents(takenOut), value, gain: value === null ? null : cents(value + takenOut - putIn) };
}

/** Splits an amount by the mix in whole rupees; the parts always add up to the amount. */
export function splitAmount(amount: number, mix: Record<FundClass, number>): Record<FundClass, number> {
  const total = Math.floor(amount);
  const equity = Math.floor((total * mix.equity) / 100);
  const gold = Math.floor((total * mix.gold) / 100);
  return { equity, gold, debt: total - equity - gold };
}

/** Units for a trade. Withdrawing (nearly) everything takes all units, so no crumbs are left behind. */
export function tradeUnits(kind: "invest" | "withdraw", amount: number, nav: number, held: number, all: boolean): { units: number; amount: number } | { error: string } {
  if (kind === "invest") {
    const units = Math.floor((amount / nav) * 1e6) / 1e6;
    return units > 0 ? { units, amount } : { error: "That amount is too small." };
  }
  const value = cents(held * nav);
  if (held <= 0 || value <= 0) return { error: "You have nothing to withdraw from this fund." };
  if (all || amount === value) return { units: held, amount: value };
  if (amount > value) return { error: "You can't withdraw more than it's worth now." };
  const units = Math.floor((amount / nav) * 1e6) / 1e6;
  return units > 0 ? { units: Math.min(units, held), amount } : { error: "That amount is too small." };
}

export interface Tip { tone: "warn" | "info"; text: string }

/** The helper's comments on what the user already holds. Plain rules, no forecasts. */
export function reviewTips(holdings: Holding[], mix: Record<FundClass, number>, money: (n: number) => string): Tip[] {
  const priced = holdings.filter((h) => h.price && h.value !== null);
  if (!priced.length || priced.length !== holdings.length) return [];
  const tips: Tip[] = [];
  const total = priced.reduce((s, h) => s + h.value!, 0);
  if (total <= 0) return [];
  for (const c of CLASSES) {
    const share = Math.round((priced.filter((h) => h.price!.cls === c).reduce((s, h) => s + h.value!, 0) / total) * 100);
    if (share - mix[c] > 10) tips.push({ tone: "warn", text: `${CLASS_LABEL[c]} is ${share}% of your practice money, and the mix for your answers is ${mix[c]}%. To even it out, put your next amount into the other types, or move about ${money(Math.round(((share - mix[c]) / 100) * total))} out.` });
  }
  for (const h of priced) {
    const pct = h.cost > 0 ? (h.gain! / h.cost) * 100 : 0;
    const worst = h.price!.stats.worstFallPct;
    if (pct <= -5) tips.push({ tone: "info", text: `${h.name} is down ${Math.abs(pct).toFixed(1)}% on what you put in.${worst !== null ? ` Its biggest fall in the last ${h.price!.stats.years} years was ${worst}%.` : ""} It may recover or fall further; nobody can know. Withdrawing now would lock in the loss.` });
  }
  return tips;
}
