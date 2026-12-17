/**
 * Builds the monthly summary email for one user from their own records only.
 * Pure function: no network, easy to test.
 */
import { endOfMonth, format, startOfMonth, subMonths } from "date-fns";
import type { Budget, Category, RecurringTransaction, SavingsGoal, Transaction } from "./types";
import { byCategory, totals } from "./calc";
import { budgetStatuses } from "./budget";
import { formatMoney } from "./format";
import { iso } from "./periods";
import { unusualSpending, upcomingBills } from "./assistant";

export interface SummaryInput {
  transactions: Transaction[];
  categories: Category[];
  budgets: Budget[];
  goals: SavingsGoal[];
  recurring: RecurringTransaction[];
  currency: string;
  name?: string | null;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** `month` is any date inside the month to summarise (normally last month). */
export function buildMonthlySummary(d: SummaryInput, month: Date, appUrl: string) {
  const money = (n: number) => formatMoney(n, d.currency);
  const from = iso(startOfMonth(month));
  const to = iso(endOfMonth(month));
  const prevM = subMonths(month, 1);
  const inMonth = d.transactions.filter((t) => t.transaction_date >= from && t.transaction_date <= to);
  const inPrev = d.transactions.filter((t) => t.transaction_date >= iso(startOfMonth(prevM)) && t.transaction_date <= iso(endOfMonth(prevM)));
  const t = totals(inMonth);
  const p = totals(inPrev);
  const cats = byCategory(inMonth, d.categories).slice(0, 5);
  const budgets = budgetStatuses(d.budgets, inMonth, d.categories).filter((s) => s.state !== "ok");
  // "Unusual" compares the summarised month with the 3 months before it.
  const unusual = unusualSpending({ transactions: d.transactions.filter((x) => x.transaction_date <= to), categories: d.categories }, endOfMonth(month)).slice(0, 3);
  const bills = upcomingBills(d.recurring, new Date(), 14).filter((b) => b.type === "expense").slice(0, 5);
  const label = format(month, "MMMM yyyy");
  const change = p.expense > 0 ? Math.round(((t.expense - p.expense) / p.expense) * 100) : null;

  const lines: string[] = [];
  lines.push(`Your ${label} summary`, "");
  if (!inMonth.length) lines.push("You didn't record any transactions this month.");
  else {
    lines.push(`Income: ${money(t.income)}`, `Spending: ${money(t.expense)}${change !== null ? ` (${change >= 0 ? "+" : ""}${change}% vs ${format(prevM, "MMMM")})` : ""}`, `Saved: ${money(t.net)}${t.income > 0 ? ` (${Math.round((t.net / t.income) * 100)}% of income)` : ""}`);
    if (cats.length) { lines.push("", "Top spending:"); for (const c of cats) lines.push(`- ${c.name}: ${money(c.value)}`); }
  }
  if (unusual.length) { lines.push("", "Unusual spending:"); for (const u of unusual) lines.push(`- ${u.name}: ${money(u.current)} vs about ${money(u.usual)} usually (${u.ratio.toFixed(1)}×)`); }
  if (budgets.length) { lines.push("", "Budgets:"); for (const b of budgets) lines.push(`- ${b.name}: ${money(b.spent)} of ${money(b.budget.amount)}${b.state === "over" ? " (over)" : " (80%+ used)"}`); }
  if (d.goals.length) { lines.push("", "Goals:"); for (const g of d.goals) lines.push(`- ${g.name}: ${money(g.current_amount)} of ${money(g.target_amount)}`); }
  if (bills.length) { lines.push("", "Bills due in the next 2 weeks:"); for (const b of bills) lines.push(`- ${b.description}: ${money(b.amount)} on ${b.next_due_date}`); }
  lines.push("", `Open the app: ${appUrl}/dashboard`, "You get this because you turned on the monthly summary in Settings. Turn it off there any time.");

  const row = (l: string, r: string, color = "#0f172a") => `<tr><td style="padding:6px 0;color:#475569">${esc(l)}</td><td style="padding:6px 0;text-align:right;font-weight:600;color:${color}">${esc(r)}</td></tr>`;
  const section = (title: string, body: string) => `<h3 style="margin:24px 0 8px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#0891b2">${esc(title)}</h3><table width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">${body}</table>`;
  let html = `<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a">`;
  html += `<p style="margin:0;color:#64748b;font-size:13px">My Expenses</p><h2 style="margin:4px 0 16px">${esc(d.name ? `Hi ${d.name.split(" ")[0]}, here's ${label}` : `Your ${label} summary`)}</h2>`;
  if (!inMonth.length) html += `<p>You didn't record any transactions this month.</p>`;
  else {
    html += `<table width="100%" cellpadding="0" cellspacing="0" style="font-size:15px">${row("Income", money(t.income), "#059669")}${row("Spending", money(t.expense) + (change !== null ? `  (${change >= 0 ? "+" : ""}${change}%)` : ""), "#e11d48")}${row("Saved", money(t.net))}</table>`;
    if (cats.length) html += section("Top spending", cats.map((c) => row(c.name, money(c.value))).join(""));
  }
  if (unusual.length) html += section("Unusual spending", unusual.map((u) => row(`${u.name} (${u.ratio.toFixed(1)}× usual)`, money(u.current), "#d97706")).join(""));
  if (budgets.length) html += section("Budgets", budgets.map((b) => row(`${b.name}${b.state === "over" ? " — over" : " — 80%+ used"}`, `${money(b.spent)} / ${money(b.budget.amount)}`, b.state === "over" ? "#e11d48" : "#d97706")).join(""));
  if (d.goals.length) html += section("Goals", d.goals.map((g) => row(g.name, `${money(g.current_amount)} / ${money(g.target_amount)}`)).join(""));
  if (bills.length) html += section("Bills due soon", bills.map((b) => row(`${b.description} · ${b.next_due_date}`, money(b.amount))).join(""));
  html += `<p style="margin:28px 0 0"><a href="${esc(appUrl)}/dashboard" style="background:#0891b2;color:#fff;padding:10px 16px;border-radius:10px;text-decoration:none;font-weight:600">Open My Expenses</a></p>`;
  html += `<p style="margin-top:24px;font-size:12px;color:#94a3b8">You get this because you turned on the monthly summary in Settings. Turn it off there any time.</p></div>`;

  return { subject: `Your ${label} spending summary`, text: lines.join("\n"), html, empty: inMonth.length === 0 };
}
