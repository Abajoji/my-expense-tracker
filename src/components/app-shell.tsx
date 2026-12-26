"use client";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  Home, ArrowLeftRight, Tags, PiggyBank, Target, Repeat, BarChart3, Settings, CreditCard, Lightbulb, Plus, LogOut, MoreHorizontal, Wallet, Sprout, TrendingUp,
} from "lucide-react";
import { cx, Spinner } from "./ui";
import { useApp } from "./app-context";
import { TransactionModal } from "./transaction-form";
import { AssistantButton } from "./assistant";
import { SafeBoundary } from "./safe-boundary";
import { DueAlerts } from "./due-alerts";

const GROUPS = [
  { title: "Everyday", items: [
    { href: "/dashboard", label: "Home", icon: Home },
    { href: "/transactions", label: "Transactions", icon: ArrowLeftRight },
    { href: "/plan", label: "Money plan", icon: Wallet },
    { href: "/recurring", label: "Bills & repeats", icon: Repeat },
  ] },
  { title: "Plan & grow", items: [
    { href: "/grow", label: "Grow money", icon: Sprout },
    { href: "/invest", label: "Practice investing", icon: TrendingUp },
    { href: "/goals", label: "Goals", icon: Target },
    { href: "/budgets", label: "Budgets", icon: PiggyBank },
    { href: "/payoff", label: "EMIs & cards", icon: CreditCard },
  ] },
  { title: "Look back", items: [
    { href: "/insights", label: "Insights", icon: Lightbulb },
    { href: "/reports", label: "Reports", icon: BarChart3 },
  ] },
  { title: "Setup", items: [
    { href: "/categories", label: "Categories", icon: Tags },
    { href: "/settings", label: "Settings", icon: Settings },
  ] },
];
const NAV = GROUPS.flatMap((g) => g.items);
const MOBILE_PRIMARY = ["/dashboard", "/transactions", "/plan"];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { profile, email, openAdd, closeAdd, addState, loading } = useApp();
  const [moreOpen, setMoreOpen] = useState(false);

  // Keyboard shortcut: press "n" anywhere (outside a text field) to add a transaction.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key.toLowerCase() !== "n" || e.metaKey || e.ctrlKey || e.altKey || addState.open) return;
      if (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return;
      e.preventDefault();
      openAdd("expense");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openAdd, addState.open]);

  const active = (href: string) => pathname === href || pathname.startsWith(href + "/");

  return (
    <div className="min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border bg-surface backdrop-blur-xl lg:flex">
        <div className="flex h-16 items-center gap-2 px-5">
          <Logo />
          <span className="hud-label text-[12px] font-semibold text-text">My Expenses</span>
        </div>
        <div className="px-3">
          <button onClick={() => openAdd("expense")} className="mb-4 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-accent text-sm font-medium text-accent-fg hover:opacity-90">
            <Plus className="size-4" /> Add transaction <kbd className="ml-1 rounded border border-accent-fg/30 px-1 text-[10px] opacity-70">N</kbd>
          </button>
        </div>
        <nav className="flex-1 space-y-4 overflow-y-auto px-3">
          {GROUPS.map((g) => (
            <div key={g.title} className="space-y-0.5">
              <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted/70">{g.title}</div>
              {g.items.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className={cx(
                    "flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition",
                    active(href) ? "bg-surface-2 font-medium text-accent shadow-[inset_2px_0_0_var(--accent)]" : "text-muted hover:bg-surface-2 hover:text-text",
                  )}
                >
                  <Icon className="size-4" /> {label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="border-t border-border p-3">
          <div className="px-3 pb-2 text-xs text-muted truncate" title={email}>{profile?.display_name || email}</div>
          <form action="/auth/signout" method="post">
            <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted hover:bg-surface-2 hover:text-text">
              <LogOut className="size-4" /> Log out
            </button>
          </form>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-20 border-b border-border bg-surface/85 backdrop-blur-xl pt-safe lg:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <Logo />
            <span className="font-semibold tracking-tight">{NAV.find((n) => active(n.href))?.label ?? "My Expenses"}</span>
          </div>
        </div>
      </header>

      <main className="lg:pl-60">
        <div className="mx-auto max-w-6xl px-4 pb-32 pt-6 sm:px-6 lg:px-10 lg:pb-12 lg:pt-10">{loading ? <div className="flex justify-center py-24"><Spinner /></div> : <div key={pathname} className="hud-page"><SafeBoundary fallback={null}><DueAlerts /></SafeBoundary>{children}</div>}</div>
      </main>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/90 backdrop-blur-xl pb-safe lg:hidden">
        <div className="grid h-16 grid-cols-5 items-center">
          {NAV.filter((n) => MOBILE_PRIMARY.includes(n.href)).slice(0, 2).map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className={cx("flex flex-col items-center gap-0.5 text-[10px]", active(href) ? "text-accent" : "text-muted")}>
              <Icon className="size-5" /> {label}
            </Link>
          ))}
          <div className="flex justify-center">
            <button onClick={() => openAdd("expense")} aria-label="Add transaction" className="grid size-12 place-items-center rounded-2xl bg-accent text-accent-fg shadow-lg shadow-accent/30 active:scale-95 transition">
              <Plus className="size-6" />
            </button>
          </div>
          {NAV.filter((n) => n.href === "/plan").map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className={cx("flex flex-col items-center gap-0.5 text-[10px]", active(href) ? "text-accent" : "text-muted")}>
              <Icon className="size-5" /> {label}
            </Link>
          ))}
          <button onClick={() => setMoreOpen((o) => !o)} className={cx("flex flex-col items-center gap-0.5 text-[10px]", moreOpen || NAV.filter((n) => !MOBILE_PRIMARY.includes(n.href)).some((n) => active(n.href)) ? "text-accent" : "text-muted")}>
            <MoreHorizontal className="size-5" /> More
          </button>
        </div>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-20 lg:hidden" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] rounded-2xl border border-border bg-surface p-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="max-h-[60dvh] space-y-3 overflow-y-auto p-1">
              {GROUPS.map((g) => {
                const items = g.items.filter((n) => !MOBILE_PRIMARY.includes(n.href));
                if (!items.length) return null;
                return (
                  <div key={g.title}>
                    <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">{g.title}</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {items.map(({ href, label, icon: Icon }) => (
                        <Link key={href} href={href} onClick={() => setMoreOpen(false)} className={cx("flex items-center gap-2.5 rounded-xl border px-3 py-3 text-sm", active(href) ? "border-accent/50 bg-surface-2 font-medium text-accent" : "border-border text-text")}>
                          <Icon className="size-4 shrink-0 text-accent" /> <span className="truncate">{label}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            <form action="/auth/signout" method="post">
              <button className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-expense">
                <LogOut className="size-4" /> Log out
              </button>
            </form>
          </div>
        </div>
      )}

      <SafeBoundary fallback={null}><AssistantButton /></SafeBoundary>
      <SafeBoundary fallback={null}><TransactionModal open={addState.open} onClose={closeAdd} defaultType={addState.type} /></SafeBoundary>
    </div>
  );
}
