/**
 * Debt payoff planner (avalanche / snowball). Uses only balances, rates and payments the user
 * typed in. Interest is estimated monthly as balance × APR / 12; real lender statements may differ.
 */
import { addMonths, format } from "date-fns";
import type { Debt } from "./types";
import { cents } from "./format";

export type Strategy = "avalanche" | "snowball";
export const MAX_MONTHS = 600;

export interface PayoffDebtResult {
  id: string;
  name: string;
  order: number;
  payoffMonth: number | null; // 1-based month index it hits 0, null if never within MAX_MONTHS
  interest: number;
}

export interface PayoffResult {
  months: number | null; // null = never paid off (payments don't cover interest)
  totalInterest: number;
  totalPaid: number;
  monthlyBudget: number;
  debts: PayoffDebtResult[];
  balances: { month: number; balance: number }[];
  underwater: string[]; // debts whose minimum doesn't cover the first month's interest
}

function order(debts: { id: string; balance: number; apr: number }[], strategy: Strategy) {
  return [...debts].sort((a, b) =>
    strategy === "avalanche" ? b.apr - a.apr || a.balance - b.balance : a.balance - b.balance || b.apr - a.apr,
  );
}

/**
 * Simulates paying a fixed monthly budget (sum of minimums + extra). Each month interest accrues,
 * every debt gets its minimum, and everything left over goes to the target debt. When a debt is
 * cleared its minimum rolls into the next target (that's what makes the plan faster).
 * With rollover=false it models paying minimums only (the baseline).
 */
export function simulatePayoff(input: Pick<Debt, "id" | "name" | "balance" | "apr" | "min_payment">[], extra: number, strategy: Strategy, rollover = true): PayoffResult {
  const active = input.filter((d) => d.balance > 0);
  const state = active.map((d) => ({ id: d.id, name: d.name, balance: Number(d.balance), apr: Number(d.apr), min: Number(d.min_payment), interest: 0, paidOff: null as number | null }));
  const minSum = state.reduce((s, d) => s + d.min, 0);
  const budget = cents(minSum + Math.max(0, extra));
  const underwater = state.filter((d) => d.min < cents((d.balance * d.apr) / 1200)).map((d) => d.name);
  const balances = [{ month: 0, balance: cents(state.reduce((s, d) => s + d.balance, 0)) }];
  let totalPaid = 0;
  let month = 0;
  const ranked = order(state, strategy).map((d) => d.id);

  while (state.some((d) => d.balance > 0.004) && month < MAX_MONTHS) {
    month++;
    for (const d of state) {
      if (d.balance <= 0) continue;
      const i = cents((d.balance * d.apr) / 1200);
      d.balance = cents(d.balance + i);
      d.interest = cents(d.interest + i);
    }
    let left = rollover ? budget : Infinity;
    for (const d of state) {
      if (d.balance <= 0) continue;
      const pay = Math.min(d.min, d.balance, left);
      d.balance = cents(d.balance - pay);
      totalPaid += pay;
      if (rollover) left = cents(left - pay);
    }
    if (rollover) {
      for (const id of ranked) {
        if (left <= 0) break;
        const d = state.find((x) => x.id === id)!;
        if (d.balance <= 0) continue;
        const pay = Math.min(d.balance, left);
        d.balance = cents(d.balance - pay);
        totalPaid += pay;
        left = cents(left - pay);
      }
    }
    for (const d of state) if (d.balance <= 0.004 && d.paidOff === null) { d.balance = 0; d.paidOff = month; }
    balances.push({ month, balance: cents(state.reduce((s, d) => s + d.balance, 0)) });
  }

  const done = state.every((d) => d.paidOff !== null);
  const rank = new Map(ranked.map((id, i) => [id, i + 1]));
  return {
    months: done ? month : null,
    totalInterest: cents(state.reduce((s, d) => s + d.interest, 0)),
    totalPaid: cents(totalPaid),
    monthlyBudget: budget,
    debts: state
      .map((d) => ({ id: d.id, name: d.name, order: rank.get(d.id)!, payoffMonth: d.paidOff, interest: d.interest }))
      .sort((a, b) => (a.payoffMonth ?? Infinity) - (b.payoffMonth ?? Infinity) || a.order - b.order),
    balances,
    underwater,
  };
}

export function monthDate(monthIndex: number, start = new Date()) {
  return format(addMonths(start, monthIndex), "MMM yyyy");
}
