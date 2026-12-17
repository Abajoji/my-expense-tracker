"use client";
import type { BudgetStatus } from "@/lib/budget";
import { useApp } from "./app-context";

/** Budget vs actual: bar = spent, tick = budget. The track scales to whichever is larger. */
export function BudgetBar({ s }: { s: BudgetStatus }) {
  const { money } = useApp();
  const budget = Number(s.budget.amount);
  const max = Math.max(budget, s.spent) || 1;
  const fill = s.state === "over" ? "bg-expense" : s.state === "warn" ? "bg-warn" : "bg-income";
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline gap-2 text-sm">
        <span className="size-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
        <span className="min-w-0 truncate font-medium">{s.name}</span>
        <span className="ml-auto shrink-0 tabular"><b>{money(s.spent)}</b> <span className="text-muted">/ {money(budget)}</span></span>
      </div>
      <div className="relative h-2.5 w-full rounded-full bg-surface-2" role="img" aria-label={`${s.name}: spent ${money(s.spent)} of ${money(budget)}`}>
        <div className={`hud-fill h-full rounded-full ${fill}`} style={{ width: `${(s.spent / max) * 100}%` }} />
        <div className="absolute -top-1 h-[18px] w-0.5 rounded bg-text/70" style={{ left: `calc(${(budget / max) * 100}% - 1px)` }} title="Budget" />
      </div>
      <div className={`text-xs ${s.state === "over" ? "text-expense" : s.state === "warn" ? "text-warn" : "text-muted"}`}>
        {s.state === "over" ? `Over by ${money(-s.remaining)}` : `${money(s.remaining)} left · ${Math.round(s.percent)}% used`}
      </div>
    </div>
  );
}
