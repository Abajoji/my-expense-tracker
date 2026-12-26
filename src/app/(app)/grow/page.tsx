"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Circle, Landmark, ShieldCheck, Sprout, TrendingUp, Receipt } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Alert, Card, CardHeader, Field, Input, PageHeader, Segmented, Select, Spinner } from "@/components/ui";
import { useData } from "@/lib/use-data";
import { createClient } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/data";
import { savingsTrend, durationLabel } from "@/lib/forecast";
import { ASSUMED_RETURNS, growPlan, prepayVsInvest, taxDeadline, type Risk } from "@/lib/money-plan";

const YEARS = [1, 2, 3, 5, 7, 10, 15, 20, 25];

export default function GrowPage() {
  const { money, settings, setSettings, userId, categories } = useApp();
  const toast = useToast();
  const { transactions, debts, loading, error } = useData(["transactions", "debts"]);
  const [cash, setCash] = useState(settings.cash_savings != null ? String(Number(settings.cash_savings)) : "");
  const risk: Risk = settings.risk_level ?? "medium";
  const years = settings.invest_years ?? 5;
  const [debtId, setDebtId] = useState("");
  const [extra, setExtra] = useState("");

  const today = useMemo(() => new Date(), []);
  const trend = useMemo(() => savingsTrend(transactions, categories, today), [transactions, categories, today]);
  const cashNum = /^\d{1,12}(\.\d{1,2})?$/.test(cash.replace(/,/g, "").trim()) ? Number(cash.replace(/,/g, "")) : null;
  const plan = useMemo(() => growPlan({ avgIncome: trend.current?.avgIncome ?? null, avgExpense: trend.current?.avgExpense ?? null, cashSavings: cashNum, debts, risk, years }), [trend, cashNum, debts, risk, years]);
  const activeDebts = debts.filter((d) => d.balance > 0);
  const chosen = activeDebts.find((d) => d.id === debtId) ?? activeDebts[0];
  const extraNum = /^\d{1,10}(\.\d{1,2})?$/.test(extra.trim()) ? Number(extra) : 0;
  const cmp = chosen && extraNum > 0 ? prepayVsInvest(chosen, extraNum, plan.rate) : null;
  const tax = taxDeadline(today);
  const inr = settings.currency === "INR";

  async function save(patch: { cash_savings?: number | null; risk_level?: Risk; invest_years?: number }) {
    const { error } = await createClient().from("user_settings").update(patch).eq("user_id", userId);
    if (error) return toast(errorMessage(error), "error");
    setSettings({ ...settings, ...patch });
  }

  if (loading) return <div className="flex justify-center py-24"><Spinner /></div>;

  const step = (done: boolean) => done ? <CheckCircle2 className="size-5 shrink-0 text-income" /> : <Circle className="size-5 shrink-0 text-muted" />;
  const emergencyDone = plan.emergencyGap === 0;
  const debtDone = plan.costlyDebts.length === 0;

  return (
    <>
      <PageHeader title="Grow money" subtitle="A step-by-step guide to growing what you save, based on your own numbers." />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <Alert tone="warn"><span className="flex items-start gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> This is an educational guide, not financial advice. The app is not a SEBI-registered adviser, doesn&apos;t recommend specific stocks or funds, and the returns shown are assumptions, not promises. Investments can lose value.</span></Alert>

      <div className="mt-6 space-y-6">
        <Card className="p-5">
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Money already saved (bank, FD)" hint="Used for your emergency fund check. Stays private.">
              <Input inputMode="decimal" value={cash} placeholder="0" onChange={(e) => setCash(e.target.value)} onBlur={() => save({ cash_savings: cash.trim() === "" ? null : cashNum })} />
            </Field>
            <div className="space-y-1.5">
              <span className="text-sm font-medium">If my investments fell 20% for a while, I would…</span>
              <Segmented value={risk} onChange={(v) => save({ risk_level: v })} options={[{ value: "low", label: "Sell" }, { value: "medium", label: "Wait" }, { value: "high", label: "Buy more" }]} />
            </div>
            <Field label="When do I need this money?">
              <Select value={String(years)} onChange={(e) => save({ invest_years: Number(e.target.value) })}>
                {YEARS.map((y) => <option key={y} value={y}>In {y} year{y > 1 ? "s" : ""}</option>)}
              </Select>
            </Field>
          </div>
          <p className="mt-3 text-xs text-muted">
            {trend.current ? <>Your usual month: income {money(trend.current.avgIncome)}, spending {money(trend.current.avgExpense)}, so about <b className={plan.surplus! >= 0 ? "text-income" : "text-expense"}>{money(plan.surplus!)}</b> left to save.</> : "Add at least one full month of income and expenses to see your monthly surplus."}
          </p>
        </Card>

        <Card>
          <CardHeader title="Your 3 steps" subtitle="In this order. Each step makes the next one safer." />
          <ol className="space-y-5 px-5 pb-5">
            <li className="flex gap-3">
              {step(emergencyDone)}
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium flex items-center gap-2"><ShieldCheck className="size-4 text-accent" /> Emergency fund: 6 months of spending</p>
                {plan.emergencyTarget === null ? <p className="mt-1 text-muted">Add a full month of spending to work out your target.</p> : (
                  <p className="mt-1 text-muted">
                    Target {money(plan.emergencyTarget)}.{" "}
                    {cashNum === null ? "Enter how much you've already saved above." : emergencyDone ? "Done. Keep it in a savings account, sweep FD or liquid fund you can withdraw any day." : <>You need {money(plan.emergencyGap!)} more{plan.monthly.toEmergency > 0 ? <>, so put about <b>{money(plan.monthly.toEmergency)}</b> a month here first.</> : "."}</>}
                  </p>
                )}
              </div>
            </li>
            <li className="flex gap-3">
              {step(debtDone)}
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium flex items-center gap-2"><Landmark className="size-4 text-accent" /> Clear costly debt (12%+ interest)</p>
                {debtDone ? <p className="mt-1 text-muted">No high-interest debt entered. 🎉</p> : (
                  <>
                    <p className="mt-1 text-muted">Paying off a {plan.costlyDebts[0].apr}% loan is like earning a guaranteed {plan.costlyDebts[0].apr}% return, better than most investments. {plan.monthly.toDebt > 0 && <>Put about <b>{money(plan.monthly.toDebt)}</b> a month extra here.</>}</p>
                    <ul className="mt-1 text-xs text-muted">{plan.costlyDebts.map((d) => <li key={d.name}>• {d.name}: {money(d.balance)} at {d.apr}%</li>)}</ul>
                    <Link href="/payoff" className="text-xs text-accent">Open the EMI & card planner</Link>
                  </>
                )}
              </div>
            </li>
            <li className="flex gap-3">
              {step(false)}
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium flex items-center gap-2"><Sprout className="size-4 text-accent" /> Invest every month (SIP)</p>
                {plan.monthly.toInvest <= 0 ? <p className="mt-1 text-muted">Nothing left to invest yet. Look at the payday split on the Money plan page to free up some money.</p> : (
                  <>
                    <p className="mt-1 text-muted">About <b>{money(plan.monthly.toInvest)}</b> a month, split for your answers like this:</p>
                    <ul className="mt-2 grid gap-2 sm:grid-cols-3">
                      <li className="rounded-xl border border-border p-3"><div className="text-xs text-muted">Growth · {plan.mix.equity}%</div><div className="font-semibold tabular">{money(plan.split.equity)}</div><p className="mt-1 text-[11px] text-muted">Nifty 50 / Sensex index fund SIP. Low cost, follows the market. Can fall a lot in a bad year; best for 5+ years.</p></li>
                      <li className="rounded-xl border border-border p-3"><div className="text-xs text-muted">Safe · {plan.mix.debt}%</div><div className="font-semibold tabular">{money(plan.split.debt)}</div><p className="mt-1 text-[11px] text-muted">RD / FD, PPF or a debt fund. Steady and predictable; lower returns.</p></li>
                      <li className="rounded-xl border border-border p-3"><div className="text-xs text-muted">Gold · {plan.mix.gold}%</div><div className="font-semibold tabular">{money(plan.split.gold)}</div><p className="mt-1 text-[11px] text-muted">Gold ETF / gold fund or digital gold. Helps when markets fall. Digital gold isn&apos;t SEBI-regulated; ETFs and funds are.</p></li>
                    </ul>
                  </>
                )}
              </div>
            </li>
          </ol>
        </Card>

        {plan.monthly.toInvest > 0 && (
          <Card>
            <CardHeader title="What it could grow to" subtitle={`If you invest ${money(plan.monthly.toInvest)} every month`} />
            <div className="px-5 pb-5">
              <ul className="divide-y divide-border">
                {plan.projections.map((p) => (
                  <li key={p.years} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5 text-sm">
                    <span className="font-medium">After {p.years} year{p.years > 1 ? "s" : ""}</span>
                    <span className="text-xs text-muted">you put in {money(p.invested)}</span>
                    <span className="tabular"><b className="text-income">{money(p.value)}</b> <span className="text-xs text-muted">(lower case {money(p.lowValue)})</span></span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[11px] text-muted">Assumes yearly returns before tax of {ASSUMED_RETURNS.equity}% growth, {ASSUMED_RETURNS.debt}% safe and {ASSUMED_RETURNS.gold}% gold (blended {plan.rate.toFixed(1)}%); the lower case is 3% less. Past returns don&apos;t guarantee future ones.</p>
            </div>
          </Card>
        )}

        {activeDebts.length > 0 && (
          <Card>
            <CardHeader title="Prepay my EMI or invest?" subtitle="Compare putting extra money into a loan vs a SIP" />
            <div className="space-y-3 px-5 pb-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Loan"><Select value={chosen?.id ?? ""} onChange={(e) => setDebtId(e.target.value)}>{activeDebts.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.apr}%)</option>)}</Select></Field>
                <Field label="Extra I could pay each month"><Input inputMode="decimal" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="e.g. 2000" /></Field>
              </div>
              {cmp && (!cmp.cleared ? (
                <p className="text-sm text-muted">Even with this extra the loan isn&apos;t cleared in 50 years. Increase the payment.</p>
              ) : cmp.baseMonths === null ? (
                <p className="text-sm">The EMI alone doesn&apos;t cover the interest, so <b>prepay first</b>: with {money(extraNum)} extra it&apos;s cleared in {durationLabel(cmp.fastMonths)}.</p>
              ) : (
                <div className="text-sm">
                  <p><b>Prepay:</b> cleared {durationLabel(cmp.baseMonths - cmp.fastMonths)} sooner and {money(cmp.interestSaved!)} less interest (guaranteed). Then investing your freed-up EMI could reach about {money(cmp.prepayWealth!)} by the original end date.</p>
                  <p className="mt-1"><b>Invest instead:</b> a {money(extraNum)} SIP could reach about {money(cmp.investWealth!)} by then (at {plan.rate.toFixed(1)}% a year, not guaranteed).</p>
                  <p className={`mt-2 font-medium ${cmp.better === "prepay" ? "text-income" : "text-accent"}`}>{cmp.better === "prepay" ? "Prepaying comes out ahead, with no risk." : `Investing may come out ahead by about ${money(cmp.investWealth! - cmp.prepayWealth!)}, but only if markets deliver; prepaying is the guaranteed option.`}</p>
                </div>
              ))}
            </div>
          </Card>
        )}

        <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="text-sm">
            <p className="font-medium">Want to try it without risking anything?</p>
            <p className="mt-1 text-muted">Put pretend money into real funds and watch what happens.</p>
          </div>
          <Link href="/invest" className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg">Practice investing</Link>
        </Card>

        <Card className="p-5">
          <div className="flex items-start gap-3">
            <TrendingUp className="mt-0.5 size-5 shrink-0 text-warn" />
            <div className="text-sm">
              <p className="font-medium">What about trading?</p>
              <p className="mt-1 text-muted">Day trading and F&amp;O (futures &amp; options) are not a reliable way to grow income. SEBI&apos;s own studies found that about 9 in 10 individual F&amp;O traders lost money. If you want to try, use only a small amount you can afford to lose completely, never borrowed money or your emergency fund, and avoid &quot;tips&quot; groups promising sure profits.</p>
            </div>
          </div>
        </Card>

        {inr && (
          <Card className="p-5">
            <div className="flex items-start gap-3">
              <Receipt className={`mt-0.5 size-5 shrink-0 ${tax.urgent ? "text-warn" : "text-accent"}`} />
              <div className="text-sm">
                <p className="font-medium">Tax saving {tax.urgent ? `· ${tax.daysLeft} days left (31 March)` : `· deadline ${tax.deadline}`}</p>
                <p className="mt-1 text-muted">Only if you file under the <b>old tax regime</b> (the new regime, which is the default, doesn&apos;t allow most of these). Invest before 31 March for it to count in that tax year:</p>
                <ul className="mt-2 space-y-1 text-xs text-muted">
                  <li>• Up to ₹1.5 lakh a year in PPF, ELSS funds, EPF, life insurance premium, home-loan principal or children&apos;s tuition (old section 80C, now section 123 of the Income-tax Act 2025).</li>
                  <li>• An extra ₹50,000 in NPS (old section 80CCD(1B)).</li>
                  <li>• Health insurance premium for you, family and parents (old section 80D).</li>
                </ul>
                <p className="mt-2 text-[11px] text-muted">Tax rules change every year. Check with a tax professional or the income tax website before you invest.</p>
              </div>
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
