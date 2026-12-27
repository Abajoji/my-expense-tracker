/**
 * Practice investing: pure calculations over pretend trades made at real published fund prices.
 * Nothing here moves money. Prices are NAVs (the price of one unit of a fund), in rupees.
 */
import { differenceInCalendarDays, format, parseISO, subYears } from "date-fns";
import { cents } from "./format";

export type FundClass = "equity" | "debt" | "gold";
export interface NavPoint { date: string; nav: number } // date is yyyy-MM-dd

export type HoldYears = 1 | 3 | 5;
export const HOLD_YEARS: HoldYears[] = [1, 3, 5];

export interface FundStats {
  yearReturnPct: number | null; // last 12 months
  worstFallPct: number | null; // biggest drop from a high to a later low, over `years`
  years: number;
  belowHighPct: number | null; // how far the latest price is under its highest, over `years`
  /** Share of all past 1-, 3- and 5-year stretches that ended lower than they began; null when there's too little history. */
  endedLowerPct: Record<HoldYears, number | null>;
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
  if (all.length < 2) return { yearReturnPct: null, worstFallPct: null, years: 0, belowHighPct: null, endedLowerPct: { 1: null, 3: null, 5: null }, risk: "Unknown" };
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
  return {
    yearReturnPct: base ? Math.round((last.nav / base.nav - 1) * 1000) / 10 : null, worstFallPct, years,
    belowHighPct: Math.round((1 - last.nav / high) * 1000) / 10,
    endedLowerPct: { 1: endedLower(list, 1), 3: endedLower(list, 3), 5: endedLower(list, 5) },
    risk,
  };
}

/** Of every stretch of `hold` years in the list, the % that ended lower. Needs 3 more years of prices than the stretch. */
function endedLower(list: NavPoint[], hold: HoldYears): number | null {
  const last = list[list.length - 1].date;
  if (list[0].date > format(subYears(parseISO(last), hold + 3), "yyyy-MM-dd")) return null;
  let start = 0;
  let total = 0;
  let lower = 0;
  for (const end of list) {
    const from = `${Number(end.date.slice(0, 4)) - hold}${end.date.slice(4)}`;
    if (from < list[0].date) continue;
    while (start + 1 < list.length && list[start + 1].date <= from) start++;
    total++;
    if (end.nav < list[start].nav) lower++;
  }
  return total ? Math.round((lower / total) * 100) : null;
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

/* ---------------- When to invest, when to withdraw ---------------- */

/** ready = in place, wait = sort this out first, check = not enough information, note = worth knowing, not a reason to act */
export type SignalState = "ready" | "wait" | "check" | "act" | "note";
export interface Signal { state: SignalState; title: string; why: string; href?: string; link?: string }

export interface TimingInput {
  emergencyGap: number | null; // null = not known
  costlyDebt: { name: string; apr: number } | null;
  surplus: number | null; // usual money left per month, in the app currency
  years: number; // until the money is needed
  mix: Record<FundClass, number>;
  holdings: Holding[];
  examples: { cls: FundClass; fund: FundPrice }[]; // only funds with an up-to-date price
}

/**
 * Signals about the user's own situation, which can be known, plus what prices did in the past.
 * Deliberately never says that a price will rise or fall.
 */
export function timing(d: TimingInput, money: (n: number) => string) {
  const invest: Signal[] = [];
  invest.push(
    d.emergencyGap === null ? { state: "check", title: "Do you have 6 months of spending saved?", why: "I can't tell yet. Enter what you have in the bank, and at least one full month of spending.", href: "/grow", link: "Fill it in on Grow money" }
    : d.emergencyGap > 0 ? { state: "wait", title: "Build your safety money first", why: "Without 6 months of spending in the bank, one surprise bill could force you to withdraw while prices are down.", href: "/grow", link: "See how much is missing" }
    : { state: "ready", title: "Your safety money is in place", why: "A surprise bill won't force you to withdraw at a bad time." });
  invest.push(d.costlyDebt
    ? { state: "wait", title: `Clear ${d.costlyDebt.name} first`, why: `It costs you ${d.costlyDebt.apr}% a year for certain. An investment would have to beat that every year just to break even.`, href: "/payoff", link: "Open EMIs & cards" }
    : { state: "ready", title: "No costly debt entered", why: "Debt at 12% or more should go first, because paying it off is a sure saving." });
  invest.push(
    d.surplus === null ? { state: "check", title: "Do you have money left each month?", why: "Add one full month of income and spending so I can work it out.", href: "/transactions", link: "Add transactions" }
    : d.surplus > 0 ? { state: "ready", title: "You usually have money left each month", why: "Only invest from what is left over, never from money for rent, bills or food." }
    : { state: "wait", title: "Nothing is left over each month yet", why: "You usually spend as much as you earn or more. Investing now would mean using bill money or borrowing.", href: "/plan", link: "Open Money plan" });
  invest.push(
    d.years < 3 ? { state: "wait", title: "Keep money you need soon out of shares and gold", why: `You said you need it in ${d.years} year${d.years === 1 ? "" : "s"}. That may be too short to recover from a fall. The steady type fits better.` }
    : d.years < 5 ? { state: "check", title: "Go light on shares", why: `You said you need it in ${d.years} years. Shares have sometimes needed longer than that to recover from a fall.` }
    : { state: "ready", title: "You have time on your side", why: `You said you don't need it for ${d.years} years, which gives a fall more time to recover. It still might not.` });

  const withdraw: Signal[] = [];
  const priced = d.holdings.filter((h) => h.price && h.value !== null);
  const complete = priced.length === d.holdings.length;
  const total = priced.reduce((s, h) => s + h.value!, 0);
  if (d.holdings.length) {
    const risky = priced.filter((h) => h.price!.cls !== "debt");
    if (d.years < 3 && risky.length) withdraw.push({ state: "act", title: "You need the money soon", why: `You said in ${d.years} year${d.years === 1 ? "" : "s"}, and ${money(risky.reduce((s, h) => s + h.value!, 0))} is in shares or gold. Moving it to the steady type bit by bit avoids having to sell after a fall.` });
    if (d.costlyDebt) withdraw.push({ state: "act", title: `You're paying ${d.costlyDebt.apr}% on ${d.costlyDebt.name}`, why: "With real money, using investments to clear costly debt often makes sense, because the interest saved is certain and the gain isn't." });
    if (complete && total > 0) {
      for (const c of CLASSES) {
        const share = Math.round((priced.filter((h) => h.price!.cls === c).reduce((s, h) => s + h.value!, 0) / total) * 100);
        if (share - d.mix[c] > 10) withdraw.push({ state: "act", title: `${CLASS_LABEL[c]} has grown too big a part`, why: `It is ${share}% of your money and your mix says ${d.mix[c]}%. Move about ${money(Math.round(((share - d.mix[c]) / 100) * total))} to the other types, or put your next amounts there.` });
      }
    }
    for (const h of priced) {
      const pct = h.cost > 0 ? (h.gain! / h.cost) * 100 : 0;
      if (pct <= -5) withdraw.push({ state: "note", title: `${h.name} is down ${Math.abs(pct).toFixed(1)}%`, why: "A fall alone isn't a reason to withdraw, because that makes the loss final. Ask instead: do I need this money soon, and do I still want this type? It may recover or fall further." });
      else if (pct >= 20) withdraw.push({ state: "note", title: `${h.name} is up ${pct.toFixed(1)}%`, why: "A gain alone isn't a reason to withdraw either. Take some out if you need the money, or if this type has become too big a part." });
    }
  }

  const prices: Signal[] = d.examples.filter((e) => e.fund.stats.belowHighPct !== null && e.fund.stats.years >= 1).map(({ cls, fund }) => {
    const b = fund.stats.belowHighPct!;
    return b < 1
      ? { state: "note", title: `${CLASS_LABEL[cls]}: at or near its highest price`, why: "That isn't a warning by itself. Prices that grow over time reach new highs often, and they can also fall from here." }
      : { state: "note", title: `${CLASS_LABEL[cls]}: ${b}% below its highest price`, why: "Your money buys more units than it did at the top. That doesn't mean the fall is over." };
  });

  const states = invest.map((s) => s.state);
  return {
    invest, withdraw, prices,
    investVerdict: states.includes("wait") ? ("wait" as const) : states.includes("check") ? ("check" as const) : ("ready" as const),
    reasonsToWithdraw: withdraw.filter((s) => s.state === "act").length,
    withdrawKnown: complete,
  };
}
