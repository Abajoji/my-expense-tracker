"use client";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleHelp, Hand, Info } from "lucide-react";
import { Alert, Card, CardHeader } from "./ui";
import { CLASS_LABEL, HOLD_YEARS, type Signal, type SignalState, type TimingInput, timing } from "@/lib/practice";

const ICON: Record<SignalState, { icon: typeof Info; tone: string; label: string }> = {
  ready: { icon: CheckCircle2, tone: "text-income", label: "Ready" },
  wait: { icon: Hand, tone: "text-expense", label: "Do this first" },
  check: { icon: CircleHelp, tone: "text-warn", label: "Check this" },
  act: { icon: AlertTriangle, tone: "text-warn", label: "A reason to withdraw" },
  note: { icon: Info, tone: "text-accent", label: "Good to know" },
};

function Signals({ list }: { list: Signal[] }) {
  return (
    <ul className="space-y-4">
      {list.map((s) => {
        const { icon: Icon, tone, label } = ICON[s.state];
        return (
          <li key={s.title} className="flex gap-3 text-sm">
            <Icon className={`mt-0.5 size-5 shrink-0 ${tone}`} aria-hidden />
            <div className="min-w-0">
              <p className="break-words font-medium">{s.title} <span className={`text-xs font-normal ${tone}`}>· {label}</span></p>
              <p className="mt-0.5 text-muted">{s.why} {s.href && <Link href={s.href} className="text-accent underline">{s.link}</Link>}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const INVEST_VERDICT = {
  wait: { tone: "warn", text: "Not yet with real money. Sort out the items marked “Do this first”." },
  check: { tone: "accent", text: "Nearly there. Check the marked items before using real money." },
  ready: { tone: "income", text: "Your basics are ready. There is no perfect day to start, so many people put in the same amount every month, whatever the price is." },
} as const;

export function InvestTiming({ input, money, pricesDone }: { input: TimingInput; money: (n: number) => string; pricesDone: boolean }) {
  const t = timing(input, money);
  const verdict = INVEST_VERDICT[t.investVerdict];
  const table = input.examples.filter((e) => HOLD_YEARS.some((y) => e.fund.stats.endedLowerPct[y] !== null));
  const waiting = <p className="text-sm text-muted">{pricesDone ? "Up-to-date prices couldn't be loaded. Try again later." : "Loading prices…"}</p>;
  return (
    <div className="space-y-6">
      <Alert tone="warn">Nobody can tell you the day a price will rise or fall, and anyone who promises that is guessing or selling something. These signals use your own situation and what prices really did before. You decide. The funds on this page are examples to practise with, not funds to buy.</Alert>

      <Card>
        <CardHeader title="When to invest" subtitle="Based on your numbers in this app and your answers" />
        <div className="space-y-5 px-5 pb-5 pt-4">
          <Alert tone={verdict.tone}><b>{verdict.text}</b></Alert>
          <Signals list={t.invest} />
        </div>
      </Card>

      <Card>
        <CardHeader title="When to withdraw" subtitle="Checked against your practice money" />
        <div className="space-y-5 px-5 pb-5 pt-4">
          {!input.holdings.length ? <p className="text-sm text-muted">You have no practice money in right now. Once you put some in, I&apos;ll check it here.</p>
            : !t.withdrawKnown ? waiting
            : <Alert tone={t.reasonsToWithdraw ? "warn" : "income"}><b>{t.reasonsToWithdraw ? `${t.reasonsToWithdraw} reason${t.reasonsToWithdraw === 1 ? "" : "s"} to think about withdrawing or moving some money.` : "I see no reason to withdraw right now."}</b></Alert>}
          {t.withdraw.length > 0 && <Signals list={t.withdraw} />}
          <div className="grid gap-4 border-t border-border pt-4 text-sm sm:grid-cols-2">
            <div><p className="font-medium">Good reasons to withdraw</p><ul className="mt-1 list-disc space-y-1 pl-4 text-muted"><li>You will need the money within about 3 years.</li><li>One type has become too big a part.</li><li>You have costly debt or an emergency.</li><li>The fund changed and no longer does what you chose it for.</li></ul></div>
            <div><p className="font-medium">Poor reasons to withdraw</p><ul className="mt-1 list-disc space-y-1 pl-4 text-muted"><li>The price fell this week and it feels scary.</li><li>Someone online says a crash is coming.</li><li>Another fund did better last year.</li><li>You want to get out now and come back at the bottom.</li></ul></div>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Where prices are now" subtitle="Compared with the highest price in up to 10 years" />
        <div className="px-5 pb-5 pt-4">{t.prices.length ? <Signals list={t.prices} /> : waiting}</div>
      </Card>

      <Card>
        <CardHeader title="How often it ended in a loss" subtitle="Share of past periods where you would have ended with less than you put in" />
        <div className="space-y-3 px-5 pb-5 pt-4">
          {table.length ? (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted"><th className="pb-2 font-medium">If you stayed for</th>{HOLD_YEARS.map((y) => <th key={y} className="pb-2 text-right font-medium">{y} year{y > 1 ? "s" : ""}</th>)}</tr></thead>
              <tbody className="divide-y divide-border">
                {table.map(({ cls, fund }) => (
                  <tr key={cls}><th scope="row" className="py-2 text-left font-medium">{CLASS_LABEL[cls]}</th>{HOLD_YEARS.map((y) => { const p = fund.stats.endedLowerPct[y]; return <td key={y} className="py-2 text-right tabular">{p === null ? "–" : `${p}%`}</td>; })}</tr>
                ))}
              </tbody>
            </table>
          ) : waiting}
          <p className="text-[11px] text-muted">Counted from the example funds&apos; real daily prices over up to 10 years, before tax. For example, 20% means 1 in 5 of those periods ended lower. The periods overlap, and 10 years is a short history, so 0% doesn&apos;t mean it can&apos;t happen.</p>
        </div>
      </Card>
    </div>
  );
}
