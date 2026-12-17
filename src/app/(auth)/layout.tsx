import Link from "next/link";
import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10 pt-safe">
      <Link href="/" className="mb-8 flex items-center gap-2">
        <Logo />
        <span className="hud-label text-[13px] font-semibold">My Expenses</span>
      </Link>
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-6 shadow-sm">{children}</div>
    </div>
  );
}
