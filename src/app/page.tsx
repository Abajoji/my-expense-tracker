import Link from "next/link";
import { BarChart3, Lock, PiggyBank, Smartphone, Wallet } from "lucide-react";

export default function Home() {
  return (
    <div className="min-h-dvh pt-safe">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2">
          <div className="grid size-8 place-items-center rounded-xl bg-accent text-accent-fg"><Wallet className="size-4" /></div>
          <span className="font-semibold tracking-tight">My Expenses</span>
        </div>
        <Link href="/login" className="text-sm font-medium text-muted hover:text-text">Log in</Link>
      </header>
      <main className="mx-auto max-w-5xl px-6 pb-20 pt-12 sm:pt-20">
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">Know where your money goes.</h1>
        <p className="mt-4 max-w-xl text-lg text-muted">A private, simple expense tracker. Log income and expenses, set budgets, track savings goals and export reports. Works on iPhone, Windows and any browser.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/signup" className="inline-flex h-11 items-center rounded-xl bg-accent px-5 text-sm font-medium text-accent-fg hover:opacity-90">Create free account</Link>
          <Link href="/login" className="inline-flex h-11 items-center rounded-xl border border-border bg-surface px-5 text-sm font-medium hover:bg-surface-2">Log in</Link>
        </div>
        <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { i: BarChart3, t: "Clear dashboard", d: "Income, spending and trends at a glance." },
            { i: PiggyBank, t: "Budgets & goals", d: "Monthly limits with alerts, and savings goals." },
            { i: Smartphone, t: "Installable", d: "Add to your iPhone home screen or Windows." },
            { i: Lock, t: "Private by design", d: "Your data is visible only to you. No ads, no bank links." },
          ].map(({ i: I, t, d }) => (
            <div key={t} className="rounded-2xl border border-border bg-surface p-5">
              <I className="size-5 text-accent" />
              <h3 className="mt-3 text-sm font-semibold">{t}</h3>
              <p className="mt-1 text-sm text-muted">{d}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
