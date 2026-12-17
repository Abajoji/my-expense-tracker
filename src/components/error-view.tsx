"use client";
import Link from "next/link";
import { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

/** Friendly fallback shown by error boundaries. Never shows technical details to the user. */
export function ErrorView({ error, retry, compact }: { error: unknown; retry?: () => void; compact?: boolean }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className={compact ? "p-4 text-sm" : "flex min-h-[50dvh] flex-col items-center justify-center px-6 py-16 text-center"}>
      <AlertTriangle className={compact ? "mb-2 size-5 text-warn" : "mb-4 size-10 text-warn"} />
      <h2 className={compact ? "font-medium" : "text-xl font-semibold"}>Something didn&apos;t load properly</h2>
      <p className="mt-2 max-w-sm text-sm text-muted">Your data is safe. Try again, and if it keeps happening, reload the app.</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {retry && (
          <button onClick={retry} className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg">
            <RotateCcw className="size-4" /> Try again
          </button>
        )}
        {!compact && <Link href="/dashboard" className="inline-flex h-10 items-center rounded-xl border border-border bg-surface px-4 text-sm font-medium">Go to dashboard</Link>}
      </div>
    </div>
  );
}
