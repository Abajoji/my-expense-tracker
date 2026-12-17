import Link from "next/link";
import { Wallet } from "lucide-react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10 pt-safe">
      <Link href="/" className="mb-8 flex items-center gap-2">
        <div className="grid size-9 place-items-center rounded-xl bg-accent text-accent-fg"><Wallet className="size-4" /></div>
        <span className="text-lg font-semibold tracking-tight">My Expenses</span>
      </Link>
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-6 shadow-sm">{children}</div>
    </div>
  );
}
