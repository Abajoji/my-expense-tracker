import Link from "next/link";
import { Logo } from "@/components/logo";
import { Particles, Reactor } from "@/components/reactor";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative grid min-h-dvh lg:grid-cols-2">
      <Particles count={14} />
      {/* Left: animated HUD panel (desktop) / compact header (mobile) */}
      <div className="relative flex flex-col items-center justify-center px-6 pt-safe lg:border-r lg:border-border">
        <Link href="/" className="mt-8 flex items-center gap-2 lg:absolute lg:left-8 lg:top-8 lg:mt-0">
          <Logo />
          <span className="hud-label text-[13px] font-semibold">My Expenses</span>
        </Link>
        <Reactor className="mt-6 w-40 sm:w-48 lg:mt-0 lg:w-[22rem] drop-shadow-[0_0_30px_rgba(34,211,238,0.35)]" />
        <div className="mt-6 hidden text-center lg:block">
          <p className="hud-label text-accent hud-type">Personal finance HUD · online</p>
          <p className="mx-auto mt-3 max-w-sm text-sm text-muted">Your spending, budgets and goals, visible only to you.</p>
        </div>
      </div>
      {/* Right: form */}
      <div className="relative flex items-start justify-center px-4 pb-10 pt-6 lg:items-center lg:py-10">
        <div className="hud-card hud-page w-full max-w-sm rounded-2xl border border-border bg-surface p-6">{children}</div>
      </div>
    </div>
  );
}
