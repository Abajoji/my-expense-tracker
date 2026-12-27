"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Bot, Info, RotateCcw, Search } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Alert, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Segmented, Select, Spinner } from "@/components/ui";
import { InvestTiming } from "@/components/invest-timing";
import { useData } from "@/lib/use-data";
import { createClient } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/data";
import { formatMoney } from "@/lib/format";
import { savingsTrend } from "@/lib/forecast";
import { allocation, growPlan, type Risk } from "@/lib/money-plan";
import { CLASSES, CLASS_LABEL, EXAMPLE_FUNDS, isStale, portfolio, reviewTips, splitAmount, type FundPrice, type PracticeTrade } from "@/lib/practice";

const YEARS = [1, 2, 3, 5, 7, 10, 15, 20, 25];
const EXAMPLE_CODES = CLASSES.map((c) => EXAMPLE_FUNDS[c].code);
const rupees = (n: number) => formatMoney(n, "INR");
const signed = (n: number) => formatMoney(n, "INR", { sign: true });
const parseAmount = (s: string) => { const v = s.replace(/,/g, "").trim(); return /^\d{1,9}(\.\d{1,2})?$/.test(v) && Number(v) > 0 ? Number(v) : null; };

const WORDS: [string, string][] = [
  ["Share (stock)", "A small piece of a company. If the company does well its price tends to rise; if not, it falls."],
  ["Fund", "A basket that many people put money into. It buys lots of shares, loans or gold, so you aren't relying on one company."],
  ["Unit and price (NAV)", "You own “units” of a fund. The price of one unit is worked out once each working day, after markets close."],
  ["Risk", "How far the price can fall, and how long it can stay down, before you need the money."],
  ["Loss", "If you withdraw when the price is lower than when you put money in, you get back less. No fund, app or adviser can remove this."],
];

function RiskBadge({ fund }: { fund: FundPrice }) {
  const r = fund.stats.risk;
  return <Badge tone={r === "Low" ? "income" : r === "Medium" ? "warn" : r === "High" ? "expense" : "muted"}>{r === "Unknown" ? "Risk not known: too new" : `${r} risk`}</Badge>;
}

function RiskFacts({ fund }: { fund: FundPrice }) {
  const { worstFallPct: worst, years, yearReturnPct: yr } = fund.stats;
  return (
    <p className="text-xs text-muted">
      {worst !== null && years >= 1 && worst < 0.1 && <>Its price barely fell at any point in the last {years} year{years === 1 ? "" : "s"}. </>}
      {worst !== null && years >= 1 && worst >= 0.1 && <>Biggest fall in the last {years} year{years === 1 ? "" : "s"}: <b className="text-text">{worst}%</b>, so {rupees(10000)} could have become {rupees(Math.round(10000 * (1 - worst / 100)))}. </>}
      {yr !== null && <>Last 12 months: <b className="text-text">{yr > 0 ? "+" : ""}{yr}%</b>. </>}
      The past doesn&apos;t tell you what comes next, and falls can be bigger than before.
    </p>
  );
}

type Trade = { kind: "invest" | "withdraw"; code: number; name: string; amount: string; max?: number };

export default function InvestPage() {
  const { settings, setSettings, userId, categories, date, version, notifyChange } = useApp();
  const toast = useToast();
  const { transactions, debts, loading: dataLoading } = useData(["transactions", "debts"]);
  const [trades, setTrades] = useState<PracticeTrade[] | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"practice" | "when">("practice");
  const [prices, setPrices] = useState<Record<number, FundPrice>>({});
  const [pricesDone, setPricesDone] = useState(false);
  const [amount, setAmount] = useState<string | null>(null);
  const [trade, setTrade] = useState<Trade | null>(null);
  const [tradeError, setTradeError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ code: number; name: string }[] | null>(null);
  const [searchError, setSearchError] = useState("");
  const [searching, setSearching] = useState(false);
  const today = useMemo(() => new Date(), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const all: PracticeTrade[] = [];
      for (let page = 0; page < 50; page++) {
        const { data, error } = await createClient().from("practice_trades").select("*").order("created_at").order("id").range(page * 1000, page * 1000 + 999);
        if (error) { if (!cancelled) { setError(errorMessage(error)); setTrades((t) => t ?? []); } return; }
        all.push(...(data ?? []).map((t) => ({ ...t, amount: Number(t.amount), units: Number(t.units), nav: Number(t.nav) }) as PracticeTrade));
        if ((data ?? []).length < 1000) break;
      }
      if (!cancelled) { setError(""); setTrades(all); }
    })();
    return () => { cancelled = true; };
  }, [version]);

  const loadPrices = useCallback(async (codes: number[]) => {
    const got: FundPrice[] = [];
    for (let i = 0; i < codes.length; i += 20) {
      const res = await fetch(`/api/invest/prices?codes=${codes.slice(i, i + 20).join(",")}`).catch(() => null);
      const json = res?.ok ? ((await res.json().catch(() => null)) as { funds?: FundPrice[] } | null) : null;
      got.push(...(json?.funds ?? []));
    }
    setPrices((p) => ({ ...p, ...Object.fromEntries(got.map((f) => [f.code, f])) }));
    return got;
  }, []);

  const codeKey = useMemo(() => (trades ? [...new Set([...EXAMPLE_CODES, ...trades.map((t) => t.scheme_code)])].sort().join(",") : ""), [trades]);
  useEffect(() => {
    if (!codeKey) return;
    let cancelled = false;
    (async () => {
      await loadPrices(codeKey.split(",").map(Number));
      if (!cancelled) setPricesDone(true);
    })();
    return () => { cancelled = true; };
  }, [codeKey, version, loadPrices]);

  const risk: Risk = settings.risk_level ?? "medium";
  const years = settings.invest_years ?? 5;
  const mix = allocation(risk, years);
  const trend = useMemo(() => savingsTrend(transactions, categories, today), [transactions, categories, today]);
  const cash = settings.cash_savings != null ? Number(settings.cash_savings) : null;
  const plan = useMemo(() => growPlan({ avgIncome: trend.current?.avgIncome ?? null, avgExpense: trend.current?.avgExpense ?? null, cashSavings: cash, debts, risk, years }), [trend, cash, debts, risk, years]);
  const inr = settings.currency === "INR";
  // Fund prices are in rupees, so the user's own surplus is only a sensible starting point in INR.
  const fromSurplus = inr && plan.monthly.toInvest >= 100;
  const amountText = amount ?? String(fromSurplus ? Math.floor(plan.monthly.toInvest) : 10000);
  const amountNum = parseAmount(amountText);
  const split = splitAmount(amountNum ?? 0, mix);
  const folio = useMemo(() => portfolio(trades ?? [], prices), [trades, prices]);
  const tips = reviewTips(folio.holdings, mix, rupees);

  async function saveAnswer(patch: { risk_level?: Risk; invest_years?: number }) {
    const { error } = await createClient().from("user_settings").update(patch).eq("user_id", userId);
    if (error) return toast(errorMessage(error), "error");
    setSettings({ ...settings, ...patch });
  }

  const openTrade = (t: Trade) => { setTradeError(""); setTrade(t); };
  const closeTrade = useCallback(() => setTrade(null), []);

  async function submitTrade(all = false) {
    if (!trade || busy) return;
    const n = all ? trade.max ?? null : parseAmount(trade.amount);
    if (!n) return setTradeError("Enter an amount above 0 with up to 2 decimals.");
    setBusy(true);
    setTradeError("");
    try {
      const res = await fetch("/api/invest/trade", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: trade.kind, code: trade.code, amount: n, all }) });
      const json = (await res.json().catch(() => ({}))) as { amount?: number; error?: string };
      if (!res.ok) setTradeError(json.error ?? "Something went wrong. Nothing was changed.");
      else {
        toast(trade.kind === "invest" ? `Put ${rupees(json.amount ?? n)} of practice money in` : `Took ${rupees(json.amount ?? n)} of practice money out`);
        setTrade(null);
        notifyChange();
      }
    } catch {
      setTradeError("I couldn't reach the server. Check your list before trying again.");
    }
    setBusy(false);
  }

  async function reset() {
    setBusy(true);
    const { error } = await createClient().from("practice_trades").delete().eq("user_id", userId);
    setBusy(false);
    if (error) return toast(errorMessage(error), "error");
    setResetting(false);
    notifyChange();
    toast("Practice money cleared");
  }

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setSearching(true);
    setSearchError("");
    setResults(null);
    const res = await fetch(`/api/invest/search?q=${encodeURIComponent(query)}`).catch(() => null);
    const json = (await res?.json().catch(() => null)) as { results?: { code: number; name: string }[]; error?: string } | null;
    if (json?.results) setResults(json.results);
    else setSearchError(json?.error ?? "Fund search isn't available right now. Try again later.");
    setSearching(false);
  }

  async function pick(code: number, name: string) {
    openTrade({ kind: "invest", code, name, amount: "" });
    if (!prices[code]) await loadPrices([code]);
  }

  if (dataLoading || trades === null) return <div className="flex justify-center py-24"><Spinner /></div>;

  const tradeFund = trade ? prices[trade.code] : undefined;
  const firstSteps: { text: string; href: string; link: string }[] = [];
  if (plan.costlyDebts.length) firstSteps.push({ text: `Pay off ${plan.costlyDebts[0].name} first. It costs you ${plan.costlyDebts[0].apr}% a year, more than investments usually earn.`, href: "/payoff", link: "Open EMIs & cards" });
  if (plan.emergencyGap !== 0) firstSteps.push({ text: "Keep about 6 months of spending in the bank, so a surprise bill never forces you to withdraw at a bad time.", href: "/grow", link: "Check mine in Grow money" });

  return (
    <>
      <PageHeader title="Practice investing" subtitle="Learn how investing feels with pretend money and real prices." actions={<Badge tone="accent">Practice money only</Badge>} />
      <Alert tone="warn"><span className="flex items-start gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> Nothing here is real money. No shares are bought and no bank or broker is connected. Real investments can lose money, and nobody can promise “no loss”. This is for learning, not financial advice.</span></Alert>
      {settings.currency === "USD" && <div className="mt-3"><Alert tone="accent"><span className="flex items-start gap-2"><Info className="mt-0.5 size-4 shrink-0" /> Living in the US? These are Indian funds, priced in rupees. For US taxpayers, funds from outside the US usually bring extra tax rules and forms (look up “PFIC” and Form 8621). Use them here to learn, not to buy.</span></Alert></div>}
      {error && <div className="mt-4"><Alert>{error}</Alert></div>}

      <Segmented className="mt-6" value={tab} onChange={setTab} options={[{ value: "practice", label: "Practise" }, { value: "when", label: "When to invest or withdraw" }]} />

      {tab === "when" && (
        <div className="mt-6">
          <InvestTiming money={rupees} pricesDone={pricesDone} input={{
            emergencyGap: plan.emergencyGap, costlyDebt: plan.costlyDebts[0] ?? null, surplus: plan.surplus, years, mix, holdings: folio.holdings,
            examples: CLASSES.flatMap((cls) => { const fund = prices[EXAMPLE_FUNDS[cls].code]; return fund && !isStale(fund.navDate, today) ? [{ cls, fund }] : []; }),
          }} />
        </div>
      )}

      {tab === "practice" && <div className="mt-6 space-y-6">
        <Card>
          <CardHeader title="Your practice money" subtitle="Separate from your transactions, balance and budgets" action={trades.length > 0 ? <Button size="sm" variant="ghost" onClick={() => setResetting(true)}><RotateCcw className="size-3.5" /> Start over</Button> : undefined} />
          {!trades.length ? (
            <EmptyState title="You haven't put any practice money in yet" body="Look at the suggestions below, choose one and tap Put in. You can take it out again at any time." />
          ) : (
            <div className="px-5 pb-5 pt-4">
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div><dt className="text-xs text-muted">Put in</dt><dd className="font-semibold tabular">{rupees(folio.putIn)}</dd></div>
                <div><dt className="text-xs text-muted">Taken out</dt><dd className="font-semibold tabular">{rupees(folio.takenOut)}</dd></div>
                <div><dt className="text-xs text-muted">Worth now</dt><dd className="font-semibold tabular">{folio.value === null ? (pricesDone ? "Price not available" : "Loading…") : rupees(folio.value)}</dd></div>
                <div><dt className="text-xs text-muted">Gain or loss</dt><dd className={`font-semibold tabular ${folio.gain === null || folio.gain === 0 ? "" : folio.gain > 0 ? "text-income" : "text-expense"}`}>{folio.gain === null ? "–" : signed(folio.gain)}</dd></div>
              </dl>
              <ul className="mt-4 divide-y divide-border border-t border-border">
                {folio.holdings.map((h) => (
                  <li key={h.code} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="break-words font-medium">{h.name}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {h.value === null ? (pricesDone ? <>Put in {rupees(h.cost)}. The latest price couldn&apos;t be loaded.</> : "Loading price…") : <>Put in {rupees(h.cost)}, worth <b className="text-text">{rupees(h.value)}</b> <span className={h.gain! > 0 ? "text-income" : h.gain! < 0 ? "text-expense" : ""}>({signed(h.gain!)})</span> · {isStale(h.price!.navDate, today) ? "old price" : "price"} from {date(h.price!.navDate)}</>}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="secondary" disabled={!h.price} onClick={() => openTrade({ kind: "invest", code: h.code, name: h.name, amount: "" })}>Add more</Button>
                      <Button size="sm" disabled={!h.price} onClick={() => openTrade({ kind: "withdraw", code: h.code, name: h.name, amount: "", max: h.value ?? 0 })}>Withdraw</Button>
                    </div>
                  </li>
                ))}
                {!folio.holdings.length && <li className="py-3 text-sm text-muted">Everything has been taken out.</li>}
              </ul>
              {tips.length > 0 && (
                <div className="mt-3 space-y-2">
                  {tips.map((t) => <Alert key={t.text} tone={t.tone === "warn" ? "warn" : "accent"}><span className="flex items-start gap-2"><Bot className="mt-0.5 size-4 shrink-0" /> {t.text}</span></Alert>)}
                </div>
              )}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Suggestions for you" subtitle="Answer two questions and I'll suggest a mix" />
          <div className="space-y-5 px-5 pb-5 pt-4">
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-muted">If my money fell 20% for a while, I would…</span>
                <Segmented value={risk} onChange={(v) => saveAnswer({ risk_level: v })} options={[{ value: "low", label: "Sell" }, { value: "medium", label: "Wait" }, { value: "high", label: "Buy more" }]} />
              </div>
              <Field label="When would I need this money?">
                <Select value={String(years)} onChange={(e) => saveAnswer({ invest_years: Number(e.target.value) })}>
                  {YEARS.map((y) => <option key={y} value={y}>In {y} year{y > 1 ? "s" : ""}</option>)}
                </Select>
              </Field>
              <Field label="Practice amount (₹)" error={amountNum === null ? "Enter an amount above 0" : undefined} hint={amount !== null ? undefined : fromSurplus ? "Starts from what you usually have left each month." : "Pretend money, so pick any amount."}>
                <Input inputMode="decimal" value={amountText} onChange={(e) => setAmount(e.target.value)} />
              </Field>
            </div>

            {firstSteps.length > 0 && (
              <Alert tone="accent">
                <span className="flex items-start gap-2"><Info className="mt-0.5 size-4 shrink-0" />
                  <span><b>Before you ever use real money:</b>
                    {firstSteps.map((s) => <span key={s.href} className="mt-1 block">{s.text} <Link href={s.href} className="underline">{s.link}</Link></span>)}
                    <span className="mt-1 block">Practising is fine in the meantime.</span>
                  </span>
                </span>
              </Alert>
            )}

            <ul className="grid gap-4 lg:grid-cols-3">
              {CLASSES.map((c) => {
                const ex = EXAMPLE_FUNDS[c];
                const f = prices[ex.code];
                const stale = f ? isStale(f.navDate, today) : false;
                return (
                  <li key={c} className="flex flex-col gap-3 rounded-xl border border-border p-4 text-sm">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-muted">{CLASS_LABEL[c]} · {mix[c]}%</span>{f && <RiskBadge fund={f} />}</div>
                      <p className="mt-1 font-medium">{ex.title}</p>
                      <p className="mt-0.5 text-lg font-semibold tabular">{rupees(split[c])}</p>
                    </div>
                    <p className="text-xs text-muted">{ex.what}</p>
                    <p className="text-xs"><b>Why:</b> <span className="text-muted">{ex.why}</span></p>
                    <p className="text-xs"><b className="text-warn">Risk:</b> <span className="text-muted">{ex.risk}</span></p>
                    {f ? <RiskFacts fund={f} /> : <p className="text-xs text-muted">{pricesDone ? "The price couldn't be loaded, so you can't practise with this one right now. Try again later." : "Loading price…"}</p>}
                    <div className="mt-auto space-y-2">
                      {f && <p className="text-[11px] text-muted">Follows {f.name}, used as an example. One unit costs {rupees(f.nav)} ({stale ? "old price" : "price"} from {date(f.navDate)}).</p>}
                      <Button size="sm" className="w-full" disabled={!f || stale || split[c] < 1} onClick={() => openTrade({ kind: "invest", code: ex.code, name: f!.name, amount: String(split[c]) })}>Put in {rupees(split[c])}</Button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="text-[11px] text-muted">The mix comes from simple rules based on your two answers. It isn&apos;t a prediction, and the app isn&apos;t a SEBI-registered adviser. Prices are the last published daily fund prices from mfapi.in, in rupees, not live market prices. Fees and tax are not included.</p>
          </div>
        </Card>

        <Card>
          <CardHeader title="Try a different fund" subtitle="Search Indian mutual funds by name" />
          <div className="space-y-3 px-5 pb-5 pt-4">
            <form onSubmit={search} className="flex gap-2">
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. nifty next 50" aria-label="Search funds" maxLength={60} />
              <Button type="submit" variant="secondary" loading={searching} disabled={searching || query.trim().length < 3}><Search className="size-4" /> Search</Button>
            </form>
            {searchError && <Alert>{searchError}</Alert>}
            {results && (results.length ? (
              <ul className="divide-y divide-border">
                {results.map((r) => (
                  <li key={r.code} className="flex items-center justify-between gap-3 py-2 text-sm"><span className="min-w-0 break-words">{r.name}</span><Button size="sm" variant="secondary" onClick={() => pick(r.code, r.name)}>Look</Button></li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted">No funds found with that name.</p>)}
          </div>
        </Card>

        <Card>
          <CardHeader title="New to investing? Start here" />
          <dl className="grid gap-4 px-5 pb-5 pt-4 sm:grid-cols-2">
            {WORDS.map(([w, d]) => <div key={w} className="text-sm"><dt className="font-medium">{w}</dt><dd className="mt-0.5 text-muted">{d}</dd></div>)}
          </dl>
        </Card>

        {trades.length > 0 && (
          <Card>
            <CardHeader title="History" subtitle="Your last 20 practice moves" />
            <ul className="divide-y divide-border px-5 pb-5 pt-2">
              {[...trades].reverse().slice(0, 20).map((t) => (
                <li key={t.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0"><span className="block break-words">{t.kind === "invest" ? "Put in" : "Took out"} · {t.scheme_name}</span><span className="text-xs text-muted">Price {rupees(t.nav)} from {date(t.nav_date)}</span></span>
                  <span className="tabular">{rupees(t.amount)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>}

      <Modal
        open={trade !== null}
        onClose={closeTrade}
        title={trade?.kind === "withdraw" ? "Withdraw practice money" : "Put practice money in"}
        footer={
          <>
            <Button variant="secondary" onClick={closeTrade}>Cancel</Button>
            {trade?.kind === "withdraw" && <Button variant="secondary" disabled={busy || !tradeFund || isStale(tradeFund.navDate, today)} onClick={() => submitTrade(true)}>Withdraw all</Button>}
            <Button loading={busy} disabled={busy || !tradeFund || isStale(tradeFund.navDate, today)} onClick={() => submitTrade()}>{trade?.kind === "withdraw" ? "Withdraw" : "Put in"}</Button>
          </>
        }
      >
        {trade && (
          <div className="space-y-4 text-sm">
            <p className="break-words font-medium">{trade.name}</p>
            {tradeFund ? (
              <>
                {trade.kind === "invest" && <div className="space-y-2"><RiskBadge fund={tradeFund} /><RiskFacts fund={tradeFund} /></div>}
                {trade.kind === "withdraw" && <p className="text-muted">Worth {rupees(trade.max ?? 0)} now. With real money this would go back to your bank in a few working days, and tax could apply to any gain.</p>}
                {isStale(tradeFund.navDate, today) && <Alert tone="warn">This fund&apos;s last price is from {date(tradeFund.navDate)}, so you can&apos;t practise with it.</Alert>}
              </>
            ) : <p className="text-muted">Loading the price. If this doesn&apos;t finish, the price isn&apos;t available right now.</p>}
            <Field label="Amount (₹)" error={tradeError || undefined}>
              <Input data-autofocus inputMode="decimal" value={trade.amount} placeholder="0" onChange={(e) => setTrade({ ...trade, amount: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter" && tradeFund && !isStale(tradeFund.navDate, today)) submitTrade(); }} />
            </Field>
            {tradeFund && <p className="text-xs text-muted">Uses the price of {rupees(tradeFund.nav)} a unit from {date(tradeFund.navDate)}. This is pretend money.</p>}
          </div>
        )}
      </Modal>
      <ConfirmDialog open={resetting} onClose={() => setResetting(false)} onConfirm={reset} loading={busy} title="Start over?" confirmLabel="Clear practice money" body="This deletes all your practice investments and their history. Your real transactions and budgets are not touched." />
    </>
  );
}
