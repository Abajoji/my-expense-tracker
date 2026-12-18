"use client";
import Link from "next/link";
import { Wallet } from "lucide-react";
import type { SafeToSpend } from "@/lib/money-plan";
import { useApp } from "./app-context";
import { Card, cx } from "./ui";

/** The one number a non-expert needs each day: how much can I spend today and still stay on plan? */
export function SafeToSpendCard({ s, compact = false }: { s: SafeToSpend | null; compact?: boolean }) {
  const { money, openAdd } = useApp();
  if (!s) {
    return (
      <Card className="p-5">
        <div className="flex items-center gap-2 text-sm font-semibold"><Wallet className="size-4 text-accent" /> Safe to spend today</div>
        <p className="mt-2 text-sm text-muted">Add your income (salary or any money in) and I&apos;ll show how much you can safely spend each day.</p>
        <button onClick={() => openAdd("income")} className="mt-3 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg">Add income</button>
      </Card>
    );
  }
  const over = s.left < 0;
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2 text-sm font-semibold"><Wallet className="size-4 text-accent" /> Safe to spend today</div>
      <div className={cx("mt-2 text-3xl font-semibold tracking-tight tabular", over ? "text-expense" : "text-income")}>{over ? money(0) : money(s.perDay)}</div>
      <p className="mt-1 text-xs text-muted">
        {over
          ? `You're ${money(-s.left)} past this month's plan. Try to spend only on essentials until payday.`
          : `${money(s.left)} left for the next ${s.daysLeft} day${s.daysLeft === 1 ? "" : "s"}, after bills, EMIs and savings.`}
      </p>
      {!compact && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-5">
          <div><dt className="text-muted">Income{s.incomeIsEstimate ? " (usual)" : ""}</dt><dd className="tabular">{money(s.expectedIncome)}</dd></div>
          <div><dt className="text-muted">Spent so far</dt><dd className="tabular">−{money(s.spentSoFar)}</dd></div>
          <div><dt className="text-muted">Bills still due</dt><dd className="tabular">−{money(s.billsLeft)}</dd></div>
          <div><dt className="text-muted">EMIs still due</dt><dd className="tabular">−{money(s.emisLeft)}</dd></div>
          <div><dt className="text-muted">Savings set aside</dt><dd className="tabular">−{money(s.savingsTarget)}</dd></div>
        </dl>
      )}
      {compact && <Link href="/plan" className="mt-2 inline-block text-xs text-accent">How is this worked out?</Link>}
    </Card>
  );
}
