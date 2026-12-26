import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy · My Expense Tracker" };

const POINTS: [string, string][] = [
  ["No bank linking", "You type, speak or photograph what you spend. The app never connects to your bank, cards or UPI apps."],
  ["No ads, never sold", "There are no ads or trackers, and your data is never sold or shared for marketing."],
  ["Only you can see your data", "Every record is locked to your login by database rules. Receipt photos are in a private folder and open only through short-lived links."],
  ["What's stored", "Your email, the transactions, categories, budgets, goals, bills, debts, practice investments and receipt photos you add, and your settings. Nothing else."],
  ["Receipt scanning", "Reading a receipt happens on your own phone or computer. The photo is only uploaded if you save the entry."],
  ["Voice entry", "Speech-to-text is done by your browser (on iPhone and Android this can use Apple's or Google's speech service). The app only receives the text."],
  ["AI assistant (optional)", "If the owner turns on the AI assistant, your question and a summary of your own numbers are sent to Google Gemini to answer it. On Google's free tier that content may be used to improve Google's products. Without it, the assistant runs entirely inside this app."],
  ["Practice investing", "It uses pretend money and never connects to a broker. Fund prices come from mfapi.in, which receives only a fund number or your search words, never who you are or your amounts."],
  ["Notifications and calendar", "Phone alerts are sent through your browser's push service with only the alert text. A calendar link is private to you and can be reset any time."],
  ["Export and delete", "Settings → Your data lets you download everything (Excel/CSV), delete all your data, or delete your account completely."],
  ["Not financial advice", "Plans, projections and suggestions in the app are educational and based only on what you enter."],
];

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12">
      <Link href="/" className="text-sm text-accent">← My Expenses</Link>
      <h1 className="mt-4 text-2xl font-semibold">Privacy, in plain words</h1>
      <p className="mt-2 text-sm text-muted">Free, no ads, no bank linking, your data is never sold.</p>
      <dl className="mt-8 space-y-5">
        {POINTS.map(([t, d]) => (
          <div key={t}>
            <dt className="font-medium">{t}</dt>
            <dd className="mt-1 text-sm text-muted">{d}</dd>
          </div>
        ))}
      </dl>
    </main>
  );
}
