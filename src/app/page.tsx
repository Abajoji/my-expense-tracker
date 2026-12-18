import Link from "next/link";
import { Logo } from "@/components/logo";
import { Particles, Reactor } from "@/components/reactor";
import { BarChart3, Lock, PiggyBank, Smartphone, Sparkles, Target } from "lucide-react";

export default function Home() {
  return (
    <div className="relative min-h-dvh overflow-hidden pt-safe">
      <Particles />
      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2">
          <Logo />
          <span className="hud-label text-[12px] font-semibold text-text">My Expenses</span>
        </div>
        <Link href="/login" className="text-sm font-medium text-muted hover:text-text">Log in</Link>
      </header>
      <main className="relative mx-auto grid max-w-6xl items-center gap-10 px-6 pb-20 pt-6 lg:grid-cols-[1.1fr_1fr] lg:pt-16">
        <div className="hud-page">
          <p className="hud-label text-accent"><span className="hud-type inline-block">System ready</span><span className="hud-caret" /></p>
          <h1 className="hud-glow-text mt-4 max-w-2xl text-4xl font-semibold tracking-tight sm:text-6xl">Know where your money goes.</h1>
          <p className="mt-5 max-w-xl text-lg text-muted">A private expense tracker with budgets, savings forecasts, payoff planning and an assistant that answers questions about your own spending. Works on iPhone, Windows and any browser.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className="hud-shine inline-flex h-11 items-center rounded-xl bg-accent px-5 text-sm font-medium text-accent-fg shadow-[0_0_24px_-4px_rgba(34,211,238,0.75)] hover:opacity-90">Create free account</Link>
            <Link href="/login" className="inline-flex h-11 items-center rounded-xl border border-border bg-surface px-5 text-sm font-medium hover:bg-surface-2">Log in</Link>
          </div>
        </div>
        <div className="flex justify-center">
          <Reactor className="w-64 sm:w-80 lg:w-[26rem] drop-shadow-[0_0_40px_rgba(34,211,238,0.35)]" />
        </div>
        <div className="hud-stagger grid gap-4 sm:grid-cols-2 lg:col-span-2 lg:grid-cols-3">
          {[
            { i: BarChart3, t: "Clear dashboard", d: "Income, spending and trends at a glance." },
            { i: PiggyBank, t: "Budgets vs actual", d: "Monthly limits per category, with alerts." },
            { i: Target, t: "Goal forecasts", d: "See when you'll hit each goal and what changed it." },
            { i: Sparkles, t: "Ask anything", d: "\u201cWhere did I spend most last month?\u201d answered from your data." },
            { i: Smartphone, t: "Installable", d: "Add it to your iPhone home screen or Windows." },
            { i: Lock, t: "Private by design", d: "Only you can see your data. No ads, no bank links." },
          ].map(({ i: I, t, d }) => (
            <div key={t} className="hud-card relative rounded-2xl border border-border bg-surface p-5">
              <I className="size-5 text-accent" />
              <h3 className="mt-3 text-sm font-semibold">{t}</h3>
              <p className="mt-1 text-sm text-muted">{d}</p>
            </div>
          ))}
        </div>
      </main>
      <footer className="mx-auto max-w-5xl px-6 pb-8 text-center text-xs text-muted">
        <Link href="/privacy" className="hover:text-text hover:underline">Privacy</Link>
      </footer>
    </div>
  );
}
