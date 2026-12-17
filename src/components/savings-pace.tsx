"use client";
import { format } from "date-fns";
import { TrendingDown, TrendingUp, Gauge } from "lucide-react";
import { useApp } from "./app-context";
import { Card, CardHeader } from "./ui";
import { durationLabel, monthLabel, type GoalForecast, type SavingsTrend } from "@/lib/forecast";

/** Explains the savings pace and which categories moved it since last month. */
export function SavingsPaceCard({ trend }: { trend: SavingsTrend }) {
  const { money } = useApp();
  if (!trend.enough || !trend.current) {
    return (
      <Card className="p-5">
        <div className="flex items-center gap-2 text-sm font-semibold"><Gauge className="size-4 text-accent" /> Savings pace</div>
        <p className="mt-2 text-sm text-muted">Not enough data yet. Forecasts start once you have at least one full month of transactions.</p>
      </Card>
    );
  }
  const cur = trend.current;
  const prev = trend.previous;
  const change = prev ? cur.avgNet - prev.avgNet : 0;
  const top = trend.drivers.slice(0, 4);
  return (
    <Card>
      <CardHeader
        title="Savings pace"
        subtitle={`Average saved per month over ${cur.months.length === 1 ? monthLabel(cur.months[0]) : `${monthLabel(cur.months[0])} – ${monthLabel(cur.months.at(-1)!)}`}`}
      />
      <div className="space-y-4 p-5 pt-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className={`text-2xl font-semibold tabular ${cur.avgNet < 0 ? "text-expense" : ""}`}>{money(cur.avgNet, { sign: true })}<span className="text-sm text-muted">/mo</span></span>
          {prev && Math.abs(change) >= 0.01 && (
            <span className={`flex items-center gap-1 text-sm ${change > 0 ? "text-income" : "text-expense"}`}>
              {change > 0 ? <TrendingUp className="size-4" /> : <TrendingDown className="size-4" />}
              {money(change, { sign: true })} vs last month&apos;s estimate
            </span>
          )}
        </div>
        <p className="text-xs text-muted">Income {money(cur.avgIncome)}/mo · Expenses {money(cur.avgExpense)}/mo</p>
        {prev && top.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-medium text-muted">
              What changed{trend.newestMonth ? ` (${monthLabel(trend.newestMonth)} entered the average${trend.droppedMonth ? `, ${monthLabel(trend.droppedMonth)} left it` : ""})` : ""}
            </p>
            <ul className="space-y-1.5">
              {top.map((d) => (
                <li key={d.name + d.kind} className="flex items-center gap-2 text-sm">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: d.color }} />
                  <span className="flex-1 truncate">
                    {d.kind === "income" ? "Income" : d.name} {d.delta > 0 ? "up" : "down"} {money(Math.abs(d.delta))}/mo
                  </span>
                  <span className={`text-xs tabular ${d.effect >= 0 ? "text-income" : "text-expense"}`}>
                    {d.effect >= 0 ? "helped" : "slowed"} {money(Math.abs(d.effect))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}

export function GoalForecastBlock({ f, trend }: { f: GoalForecast; trend: SavingsTrend }) {
  const { money } = useApp();
  if (f.status === "complete") return null;
  const box = "mt-4 rounded-xl border border-border bg-surface-2/60 p-3 text-xs";
  if (f.status === "no-data") return <div className={box}><span className="text-muted">Forecast: not enough data yet (needs one full month of transactions).</span></div>;
  if (f.status === "not-saving")
    return (
      <div className={box}>
        <p className="font-medium text-expense">At your current pace you&apos;re not saving ({money(trend.current!.avgNet, { sign: true })}/mo), so this goal has no reachable date.</p>
        {f.neededPerMonth !== null && <p className="mt-1 text-muted">You&apos;d need to save {money(f.neededPerMonth)}/mo to hit your target date.</p>}
        {trend.drivers[0] && trend.drivers[0].effect < 0 && <p className="mt-1 text-muted">Biggest factor: {trend.drivers[0].name} {trend.drivers[0].kind === "income" ? "down" : "up"} {money(Math.abs(trend.drivers[0].delta))}/mo.</p>}
      </div>
    );
  const moved = f.prevMonthsToGoal !== null ? f.monthsToGoal! - f.prevMonthsToGoal : null;
  const mainDriver = trend.drivers.find((d) => (moved !== null && moved > 0 ? d.effect < 0 : d.effect > 0));
  return (
    <div className={box}>
      <p>
        <span className="text-muted">Forecast: </span>
        <b className="text-text">{durationLabel(f.monthsToGoal!)}</b> <span className="text-muted">(around {format(f.eta!, "MMM yyyy")})</span>
        {f.vsTarget !== null && (
          <span className={f.vsTarget > 0 ? " text-expense" : " text-income"}>
            {" · "}{f.vsTarget > 0 ? `${f.vsTarget} mo after target` : f.vsTarget < 0 ? `${-f.vsTarget} mo ahead of target` : "on target"}
          </span>
        )}
      </p>
      {moved !== null && Math.abs(moved) >= 0.25 && (
        <p className="mt-1 text-muted">
          {moved > 0 ? "Pushed back" : "Brought forward"} by {durationLabel(Math.abs(moved))} since last month
          {mainDriver ? `, mainly ${mainDriver.kind === "income" ? `income ${mainDriver.delta > 0 ? "up" : "down"}` : `${mainDriver.name} ${mainDriver.delta > 0 ? "up" : "down"}`} ${money(Math.abs(mainDriver.delta))}/mo` : ""}.
        </p>
      )}
      {f.vsTarget !== null && f.vsTarget > 0 && f.neededPerMonth !== null && <p className="mt-1 text-muted">To hit the target date, save {money(f.neededPerMonth)}/mo.</p>}
      <p className="mt-1 text-[11px] text-muted/80">Assumes all monthly savings go to this goal.</p>
    </div>
  );
}
