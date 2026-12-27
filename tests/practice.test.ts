import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, fundStats, isStale, portfolio, reviewTips, splitAmount, timing, tradeUnits, type TimingInput, type FundPrice, type PracticeTrade } from "../src/lib/practice";
import { answer } from "../src/lib/assistant";

const price = (code: number, nav: number, cls: FundPrice["cls"] = "equity"): FundPrice => ({ code, name: `Fund ${code}`, category: "", cls, nav, navDate: "2026-12-24", stats: { yearReturnPct: 5, worstFallPct: 38, years: 10, belowHighPct: 6, endedLowerPct: { 1: 20, 3: 5, 5: 0 }, risk: "High" } });
let n = 0;
const trade = (kind: PracticeTrade["kind"], code: number, amount: number, nav: number): PracticeTrade => ({ id: String(++n), kind, scheme_code: code, scheme_name: `Fund ${code}`, amount, units: amount / nav, nav, nav_date: "2026-12-01", created_at: `2026-12-01T00:00:${String(n).padStart(2, "0")}Z` });
const mix = { equity: 50, debt: 35, gold: 15 };

test("gain and loss after a rise, a part withdrawal and a fall", () => {
  const trades = [trade("invest", 1, 1000, 100), trade("withdraw", 1, 600, 120)]; // 10 units, then 5 out at 120
  const up = portfolio(trades, { 1: price(1, 130) });
  assert.equal(up.holdings[0].cost, 500);
  assert.equal(up.value, 650);
  assert.equal(up.gain, 250); // 650 held + 600 out - 1000 in
  const down = portfolio(trades, { 1: price(1, 50) });
  assert.equal(down.value, 250);
  assert.equal(down.holdings[0].gain, -250);
  assert.equal(down.gain, -150);
});

test("a missing price is never guessed", () => {
  const f = portfolio([trade("invest", 1, 1000, 100), trade("invest", 2, 1000, 100)], { 1: price(1, 110) });
  assert.equal(f.value, null);
  assert.equal(f.gain, null);
  assert.equal(f.holdings.find((h) => h.code === 2)!.value, null);
});

test("withdrawing", () => {
  assert.deepEqual(tradeUnits("withdraw", 1, 178.0805, 5.615437, true), { units: 5.615437, amount: 1000 });
  assert.ok("error" in tradeUnits("withdraw", 1000.01, 178.0805, 5.615437, false));
  assert.ok("error" in tradeUnits("withdraw", 10, 100, 0, true));
  const t = tradeUnits("withdraw", 999.99, 178.0805, 5.615437, false);
  assert.ok("units" in t && t.units <= 5.615437);
});

test("risk comes from the real worst fall, whatever the order of the rows", () => {
  const pts = [["2026-12-24", 90], ["2020-01-01", 100], ["2020-03-23", 62], ["2025-12-20", 80], ["2023-01-01", 120]].map(([date, nav]) => ({ date: String(date), nav: Number(nav) }));
  const s = fundStats(pts);
  assert.equal(s.worstFallPct, 38);
  assert.equal(s.yearReturnPct, 12.5);
  assert.equal(s.risk, "High");
  assert.equal(fundStats(pts.filter((p) => p.date > "2025-01-01")).risk, "Unknown");
});

test("split adds up, stale prices, fund types", () => {
  const s = splitAmount(10001, mix);
  assert.equal(s.equity + s.debt + s.gold, 10001);
  assert.equal(isStale("2026-12-24", new Date(2026, 11, 28)), false);
  assert.equal(isStale("2026-12-10", new Date(2026, 11, 28)), true);
  assert.equal(classify("Other Scheme - Index Funds", "UTI Nifty 50 Index Fund - Direct Plan - Growth"), "equity");
  assert.equal(classify("Income/Debt Oriented Schemes - Liquid Fund", "DSP Liquid Fund"), "debt");
  assert.equal(classify("Other Scheme - FoF Domestic", "HDFC Gold ETF Fund of Fund"), "gold");
  assert.equal(classify("Hybrid Scheme - Aggressive Hybrid Fund", "X Equity and Debt Fund"), "equity");
});

test("tips flag a lopsided mix and a fall", () => {
  const f = portfolio([trade("invest", 1, 1000, 100)], { 1: price(1, 90) });
  const tips = reviewTips(f.holdings, mix, (x) => `₹${x}`);
  assert.match(tips[0].text, /Shares is 100%.*50%/);
  assert.match(tips[1].text, /down 10\.0%/);
});

test("assistant is honest about no-loss investing and leaves spending questions alone", () => {
  const data = { transactions: [], categories: [], budgets: [], goals: [], recurring: [], debts: [], currency: "INR" };
  assert.match(answer("invest in stocks with no loss", data).text, /Nobody can promise/);
  assert.doesNotMatch(answer("how much did I spend on stocks", data).text, /Practice investing/);
});

test("distance from the high, and how often a stretch ended lower", () => {
  // Rises 1 a month for 8 years, then drops by half in the last month.
  const pts = Array.from({ length: 97 }, (_, i) => ({ date: `${2018 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-01`, nav: i === 96 ? 97 : 100 + i }));
  const s = fundStats(pts);
  assert.equal(s.belowHighPct, 50.3); // 97 against 195
  assert.equal(s.endedLowerPct[1], 1); // 1 of 85 one-year stretches
  assert.equal(s.endedLowerPct[5], 3); // 1 of 37 five-year stretches
  assert.equal(fundStats(pts.slice(-60)).endedLowerPct[3], null); // too little history
});

const base: TimingInput = { emergencyGap: 0, costlyDebt: null, surplus: 5000, years: 10, mix, holdings: [], examples: [] };
const inr = (x: number) => `₹${x}`;

test("when to invest: ready, wait and unknown", () => {
  assert.equal(timing(base, inr).investVerdict, "ready");
  assert.equal(timing({ ...base, emergencyGap: null }, inr).investVerdict, "check");
  assert.equal(timing({ ...base, emergencyGap: null, costlyDebt: { name: "Card", apr: 36 } }, inr).investVerdict, "wait");
  assert.equal(timing({ ...base, surplus: 0 }, inr).investVerdict, "wait");
  assert.equal(timing({ ...base, years: 1 }, inr).investVerdict, "wait");
});

test("when to withdraw: need, drift and debt are reasons; a fall alone is not", () => {
  const even = [trade("invest", 1, 500, 100), trade("invest", 2, 350, 100), trade("invest", 3, 150, 100)];
  const down = { 1: price(1, 90), 2: price(2, 100, "debt"), 3: price(3, 100, "gold") };
  const fall = timing({ ...base, holdings: portfolio(even, down).holdings }, inr);
  assert.equal(fall.reasonsToWithdraw, 0);
  assert.match(fall.withdraw[0].title, /down 10\.0%/);
  assert.equal(timing({ ...base, years: 1, holdings: portfolio(even, down).holdings }, inr).withdraw[0].state, "act");
  const lopsided = timing({ ...base, holdings: portfolio([trade("invest", 1, 1000, 100)], { 1: price(1, 100) }).holdings }, inr);
  assert.match(lopsided.withdraw[0].why, /100%.*50%.*₹500/);
  assert.equal(timing({ ...base, holdings: portfolio(even, {}).holdings }, inr).withdrawKnown, false);
});
