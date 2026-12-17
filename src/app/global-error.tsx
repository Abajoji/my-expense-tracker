"use client";

/** Last-resort fallback if the root layout itself fails. Uses inline styles (global CSS isn't loaded here). */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "#02060a", color: "#dff7ff", fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif", textAlign: "center", padding: 24 }}>
        <title>My Expenses</title>
        <div>
          <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Something didn&apos;t load properly</h1>
          <p style={{ color: "#7fa3b3", margin: "0 0 20px", fontSize: 14 }}>Your data is safe. Please try again.</p>
          <button onClick={() => retry()} style={{ background: "#22d3ee", color: "#02060a", border: 0, borderRadius: 12, padding: "10px 18px", fontWeight: 600, fontSize: 14, marginRight: 8 }}>Try again</button>
          <a href="/dashboard" style={{ color: "#22d3ee", fontSize: 14 }}>Go to dashboard</a>
        </div>
      </body>
    </html>
  );
}
