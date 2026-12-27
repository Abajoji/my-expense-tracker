/**
 * Rule-based finance assistant. Answers questions using only the signed-in user's own records.
 * No external AI service is called.
 */
import { endOfMonth, endOfWeek, endOfYear, format, parseISO, startOfMonth, startOfWeek, startOfYear, subDays, subMonths, subWeeks, subYears } from "date-fns";
import type { Budget, Category, RecurringTransaction, SavingsGoal, Transaction } from "./types";
import { byCategory, totals } from "./calc";
import { budgetStatuses } from "./budget";
import { savingsTrend, goalForecast, durationLabel } from "./forecast";
import { cents, formatMoney } from "./format";
import { FREQUENCY_LABELS } from "./types";
import { isGoalPlanQuestion, parseAmount, parseDeadline, planGoal, prettyDate } from "./goal-plan";
import { isSpendLog, parseSpends } from "./quick-add";

/** Currency the user named in the question, if any. */
function currencyIn(q: string): string | null {
  if (/\busd\b|\bdollars?\b|\$/.test(q)) return "USD";
  if (/\binr\b|\brupees?\b|\brs\.?\s|₹|\blakhs?\b|\bcrores?\b/.test(q)) return "INR";
  if (/\beur\b|\beuros?\b|€/.test(q)) return "EUR";
  if (/\bgbp\b|\bpounds?\b|£/.test(q)) return "GBP";
  return null;
}

export interface AssistantData {
  transactions: Transaction[];
  categories: Category[];
  budgets: Budget[];
  goals: SavingsGoal[];
  recurring: RecurringTransaction[];
  currency: string;
}

import { SUGGESTED_QUESTIONS, type AssistantAnswer } from "./assistant-shared";
export { SUGGESTED_QUESTIONS, type AssistantAnswer };

interface Period {
  from: string;
  to: string;
  label: string;
}

const iso = (d: Date) => format(d, "yyyy-MM-dd");
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_SHORT = MONTHS.map((m) => m.slice(0, 3));



/** Finds a time period mentioned in the question. Returns null if none. */
export function parsePeriod(q: string, today: Date): Period | null {
  const m = (from: Date, to: Date, label: string): Period => ({ from: iso(from), to: iso(to), label });
  if (/\btoday\b/.test(q)) return m(today, today, "today");
  if (/\byesterday\b/.test(q)) { const y = subDays(today, 1); return m(y, y, "yesterday"); }
  if (/\blast week\b|\bprevious week\b/.test(q)) { const w = subWeeks(today, 1); return m(startOfWeek(w, { weekStartsOn: 1 }), endOfWeek(w, { weekStartsOn: 1 }), "last week"); }
  if (/\bthis week\b/.test(q)) return m(startOfWeek(today, { weekStartsOn: 1 }), endOfWeek(today, { weekStartsOn: 1 }), "this week");
  if (/\blast month\b|\bprevious month\b/.test(q)) { const p = subMonths(today, 1); return m(startOfMonth(p), endOfMonth(p), format(p, "MMMM yyyy")); }
  if (/\bthis month\b|\bso far this month\b|\bcurrent month\b/.test(q)) return m(startOfMonth(today), endOfMonth(today), "this month");
  if (/\blast year\b|\bprevious year\b/.test(q)) { const y = subYears(today, 1); return m(startOfYear(y), endOfYear(y), String(y.getFullYear())); }
  if (/\bthis year\b|\bytd\b|\byear to date\b/.test(q)) return m(startOfYear(today), endOfYear(today), String(today.getFullYear()));
  const lastN = q.match(/\b(?:last|past) (\d{1,3}) (day|week|month)s?\b/);
  if (lastN) {
    const n = Number(lastN[1]);
    const from = lastN[2] === "day" ? subDays(today, n - 1) : lastN[2] === "week" ? subDays(today, n * 7 - 1) : subMonths(today, n);
    return m(from, today, `the last ${n} ${lastN[2]}${n === 1 ? "" : "s"}`);
  }
  for (let i = 0; i < 12; i++) {
    const re = new RegExp(`\\b(${MONTHS[i]}|${MONTH_SHORT[i]})\\b(?:\\s+(\\d{4}))?`);
    const mm = q.match(re);
    if (mm && !(MONTH_SHORT[i] === "may" && !/\bmay\s+\d{4}\b|\bin may\b/.test(q))) {
      let year = mm[2] ? Number(mm[2]) : today.getFullYear();
      if (!mm[2] && i > today.getMonth()) year -= 1; // most recent such month
      const d = new Date(year, i, 1);
      return m(startOfMonth(d), endOfMonth(d), format(d, "MMMM yyyy"));
    }
  }
  const yr = q.match(/\b(20\d{2})\b/);
  if (yr) { const d = new Date(Number(yr[1]), 0, 1); return m(startOfYear(d), endOfYear(d), yr[1]); }
  return null;
}

function findCategory(q: string, categories: Category[]): Category | null {
  const sorted = [...categories].sort((a, b) => b.name.length - a.name.length);
  for (const c of sorted) {
    const n = c.name.toLowerCase();
    if (q.includes(n)) return c;
    const singular = n.replace(/s$/, "");
    if (singular.length >= 3 && new RegExp(`\\b${singular.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(q)) return c;
  }
  return null;
}

const within = (txs: Transaction[], p: Period) => txs.filter((t) => t.transaction_date >= p.from && t.transaction_date <= p.to);

export function unusualSpending(data: Pick<AssistantData, "transactions" | "categories">, today: Date) {
  // Compare this month so far (pro-rated is misleading early in a month) with the average of the
  // previous 3 complete months; only flag categories with a meaningful baseline.
  const cur = { from: iso(startOfMonth(today)), to: iso(today) };
  const prev = [1, 2, 3].map((k) => { const d = subMonths(today, k); return { from: iso(startOfMonth(d)), to: iso(endOfMonth(d)) }; });
  const spend = (p: { from: string; to: string }) => {
    const m = new Map<string, number>();
    for (const t of data.transactions) if (t.type === "expense" && t.transaction_date >= p.from && t.transaction_date <= p.to) m.set(t.category_id ?? "", (m.get(t.category_id ?? "") ?? 0) + Number(t.amount));
    return m;
  };
  const now = spend(cur);
  const hist = prev.map(spend);
  const monthsWithData = prev.filter((p) => data.transactions.some((t) => t.transaction_date >= p.from && t.transaction_date <= p.to)).length;
  if (monthsWithData === 0) return [];
  const cat = new Map(data.categories.map((c) => [c.id, c]));
  const out: { id: string; name: string; color: string; current: number; usual: number; ratio: number }[] = [];
  for (const [k, v] of now) {
    const usual = hist.reduce((s, h) => s + (h.get(k) ?? 0), 0) / monthsWithData;
    if (usual < 20 || v < 50) continue; // ignore tiny amounts / new categories
    const ratio = v / usual;
    if (ratio >= 1.5) {
      const c = k ? cat.get(k) : undefined;
      out.push({ id: k, name: c?.name ?? "Uncategorized", color: c?.color ?? "#94a3b8", current: cents(v), usual: cents(usual), ratio });
    }
  }
  return out.sort((a, b) => b.ratio - a.ratio);
}

export function upcomingBills(recurring: RecurringTransaction[], today: Date, days = 14) {
  const until = iso(subDays(today, -days));
  const t = iso(today);
  return recurring
    .filter((r) => r.is_active && r.next_due_date <= until)
    .map((r) => ({ ...r, overdue: r.next_due_date < t, dueToday: r.next_due_date === t }))
    .sort((a, b) => a.next_due_date.localeCompare(b.next_due_date));
}

export function answer(question: string, data: AssistantData, today = new Date()): AssistantAnswer {
  const q = question.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
  const money = (n: number) => formatMoney(n, data.currency);
  const tx = data.transactions;
  const fmtDate = (d: string) => format(parseISO(d), "MMM d, yyyy");

  // --- goal planning ("my target is to build 50000", "save 5 lakh in 2 years")
  if (isGoalPlanQuestion(q)) {
    const target = parseAmount(q)!;
    const deadline = parseDeadline(q, today);
    const plan = planGoal(target, savingsTrend(tx, data.categories, today), today, deadline);
    const lines: string[] = [`Here's a plan to reach ${money(target)}.`];
    if (plan.pace === null) lines.push("I need at least one full month of income and expenses to measure how much you save, so this is based on the target alone.");
    else if (plan.pace <= 0) lines.push(`Right now you're spending more than you earn (about ${money(plan.pace)} a month), so you'd need to cut spending or add income before this goal can move.`);
    else lines.push(`At your current pace of about ${money(plan.pace)} saved a month, you'd get there in ${durationLabel(plan.monthsAtPace!)} (around ${plan.etaAtPace}).`);
    if (plan.deadline) lines.push(`To hit it by ${prettyDate(plan.deadline)} you need to set aside ${money(plan.neededPerMonth!)} a month${plan.pace && plan.pace > 0 ? (plan.neededPerMonth! > plan.pace ? `, which is ${money(plan.neededPerMonth! - plan.pace)} more than you save now` : ", which your current pace already covers") : ""}.`);
    const named = currencyIn(q);
    if (named && named !== data.currency.toUpperCase()) lines.push(`Note: you said ${named}, but your app uses ${data.currency}. I treated the number as ${data.currency}; convert it at today's rate if you meant ${named}.`);
    const ask: string[] = [];
    if (!plan.deadline) ask.push("When do you want to reach it? (e.g. \"in 2 years\" or \"by December 2028\")");
    ask.push("How much have you already saved towards it?");
    if (plan.pace === null) ask.push("Roughly what do you earn and spend each month? (or add a month of income and expenses in the app)");
    lines.push(`To make the plan sharper, tell me:\n- ${ask.join("\n- ")}`);
    lines.push("Want it as a savings goal you can track? Nothing is saved until you tap the button.");
    const dateQ = plan.deadline ? [] : [`I want to save ${money(target)} in 2 years`];
    return {
      text: lines.join("\n\n"),
      rows: plan.options.map((o) => ({ label: `In ${o.months / 12} year${o.months > 12 ? "s" : ""} (${prettyDate(o.date)})`, value: `${money(o.perMonth)}/mo` })),
      action: { type: "create_goal", name: `Save ${money(target)}`, target_amount: target, target_date: plan.deadline ?? plan.options[1].date },
      suggestions: [...dateQ, "How can I cut my spending?", "Where did I spend the most last month?"].slice(0, 3),
    };
  }

  if (isSpendLog(q)) {
    const items = parseSpends(question, data.categories, tx, today);
    if (items.length) {
      const total = items.reduce((s, i) => s + (i.type === "expense" ? i.amount : 0), 0);
      return {
        text: items.length === 1
          ? `Got it. Check the details below and tap Save. You can change the category or date first.`
          : `Got it: ${items.length} entries${total > 0 ? `, ${money(total)} spent` : ""}. Check the details below and tap Save. You can change any category or date first.`,
        action: { type: "add_transactions", items },
        suggestions: [],
      };
    }
  }

  // --- investing: always the same honest answer, pointing to the practice page
  if ((/\bwhen (should|do|to|can)\b.*\b(sell|withdraw)\b/.test(q) || /\b(invest(ing|ments?)?|stocks?|share market|shares|mutual funds?|sip)\b/.test(q)) && !/how much|spent|spend|income|earn/.test(q) && !findCategory(q, data.categories)) {
    const promise = /no[ -]?loss|without (any )?(loss|risk)|risk[ -]?free|guarante|sure (profit|return)/.test(q);
    return {
      text: `${promise ? "Nobody can promise investing without losses: prices go down as well as up. What you can do is spread your money and only invest what you won't need soon.\n\n" : ""}A good order for a beginner is: keep about 6 months of spending in the bank, clear debt that costs 12% or more, then invest a little every month across shares, steadier funds and gold.\n\nOpen Practice investing in the menu to try it with pretend money. It suggests a mix for you, shows how far each part has fallen before, and lets you put money in and withdraw it. Its "When to invest or withdraw" tab checks your own numbers for reasons to wait, invest or take money out; nobody can know the right day in advance. No real money is used. This is for learning, not financial advice.`,
      suggestions: ["How can I cut my spending?", "How fast can I clear my debts?"],
    };
  }

  if (!tx.length && !data.goals.length && !data.recurring.length) {
    return { text: "You haven't added any transactions yet, so there's nothing to analyse. Add a few expenses or income and ask me again.", suggestions: [] };
  }

  const period = parsePeriod(q, today);
  const category = findCategory(q, data.categories);

  // --- help
  if (/^(hi|hello|hey|help|what can you do)/.test(q)) {
    return { text: "I can answer questions about your own spending, budgets, goals and bills. Try one of these:", suggestions: SUGGESTED_QUESTIONS };
  }

  // --- unusual spending
  if (/unusual|anomal|spik|weird|more than usual|higher than usual/.test(q)) {
    const u = unusualSpending(data, today);
    if (!u.length) return { text: "Nothing unusual this month: no category is running at 1.5× or more of your average for the last 3 months." };
    return {
      text: `${u.length} ${u.length === 1 ? "category is" : "categories are"} running well above your usual this month:`,
      rows: u.map((x) => ({ label: x.name, value: `${money(x.current)} vs usual ${money(x.usual)} (${x.ratio.toFixed(1)}×)`, color: x.color })),
    };
  }

  // --- bills
  if (/bill|due|upcoming|recurring|subscription|emi/.test(q) && !/how much|spent|spend/.test(q)) {
    const b = upcomingBills(data.recurring, today, 30);
    if (!b.length) return { text: data.recurring.length ? "No recurring items are due in the next 30 days." : "You haven't set up any recurring schedules yet. Add them on the Recurring page." };
    return {
      text: `Coming up in the next 30 days (${b.length}):`,
      rows: b.map((r) => ({ label: `${r.description} · ${FREQUENCY_LABELS[r.frequency]}`, value: `${r.type === "income" ? "+" : ""}${money(r.amount)} · ${r.overdue ? "overdue since " : r.dueToday ? "due today " : "due "}${r.overdue || r.dueToday ? (r.overdue ? fmtDate(r.next_due_date) : "") : fmtDate(r.next_due_date)}` })),
    };
  }

  // --- goals
  if (/goal|reach|save up|saving for|savings target/.test(q)) {
    if (!data.goals.length) return { text: "You don't have any savings goals yet. Create one on the Goals page and I'll forecast when you'll reach it." };
    const trend = savingsTrend(tx, data.categories, today);
    const rows = data.goals.map((g) => {
      const f = goalForecast(g, trend, today);
      const v =
        f.status === "complete" ? "Completed 🎉"
        : f.status === "no-data" ? "Not enough data (needs a full month of transactions)"
        : f.status === "not-saving" ? "Not reachable at current pace (you're not saving)"
        : `${durationLabel(f.monthsToGoal!)} (≈ ${format(f.eta!, "MMM yyyy")})${f.vsTarget ? `, ${f.vsTarget > 0 ? `${f.vsTarget} mo late` : `${-f.vsTarget} mo early`}` : ""}`;
      return { label: `${g.name}: ${money(Math.max(0, g.target_amount - g.current_amount))} to go`, value: v };
    });
    const pace = trend.current ? ` Your average savings pace is ${money(trend.current.avgNet)}/month over the last ${trend.current.months.length} full month${trend.current.months.length === 1 ? "" : "s"}.` : "";
    const drv = trend.drivers[0];
    const why = drv && trend.previous ? ` Biggest recent change: ${drv.kind === "income" ? "income" : drv.name} ${drv.delta > 0 ? "up" : "down"} ${money(Math.abs(drv.delta))}/month, which ${drv.effect >= 0 ? "sped up" : "slowed"} your goals.` : "";
    return { text: `Goal forecast, assuming all savings go to each goal.${pace}${why}`, rows };
  }

  // --- budget
  if (/budget|over spend|overspend|limit/.test(q)) {
    if (!data.budgets.length) return { text: "You haven't set any budgets yet. Add one on the Budgets page." };
    const mp = { from: iso(startOfMonth(today)), to: iso(endOfMonth(today)), label: "this month" };
    const st = budgetStatuses(data.budgets, within(tx, mp), data.categories);
    const over = st.filter((s) => s.state === "over");
    return {
      text: over.length ? `You're over budget in ${over.length} ${over.length === 1 ? "budget" : "budgets"} this month.` : "You're within all your budgets this month.",
      rows: st.map((s) => ({ label: s.name, value: `${money(s.spent)} of ${money(s.budget.amount)} (${Math.round(s.percent)}%)${s.remaining < 0 ? `, over by ${money(-s.remaining)}` : `, ${money(s.remaining)} left`}`, color: s.color })),
    };
  }

  // --- compare periods
  if (/compare|vs\.?|versus|than last|more than|less than|difference/.test(q)) {
    const a = period ?? { from: iso(startOfMonth(today)), to: iso(endOfMonth(today)), label: "this month" };
    const start = parseISO(a.from);
    const pPrev = subMonths(start, 1);
    const b = { from: iso(startOfMonth(pPrev)), to: iso(endOfMonth(pPrev)), label: format(pPrev, "MMMM yyyy") };
    const ta = totals(within(tx, a));
    const tb = totals(within(tx, b));
    const ca = new Map(byCategory(within(tx, a), data.categories).map((c) => [c.name, c]));
    const cb = new Map(byCategory(within(tx, b), data.categories).map((c) => [c.name, c]));
    const diffs = [...new Set([...ca.keys(), ...cb.keys()])]
      .map((n) => ({ n, d: (ca.get(n)?.value ?? 0) - (cb.get(n)?.value ?? 0), color: ca.get(n)?.color ?? cb.get(n)?.color }))
      .filter((x) => Math.abs(x.d) >= 0.01)
      .sort((x, y) => Math.abs(y.d) - Math.abs(x.d))
      .slice(0, 5);
    const diff = cents(ta.expense - tb.expense);
    return {
      text: `You spent ${money(ta.expense)} ${a.label} vs ${money(tb.expense)} in ${b.label} (${diff >= 0 ? "+" : "−"}${money(Math.abs(diff))}). Income: ${money(ta.income)} vs ${money(tb.income)}. Biggest category changes:`,
      rows: diffs.map((x) => ({ label: x.n, value: `${x.d > 0 ? "+" : "−"}${money(Math.abs(x.d))}`, color: x.color })),
    };
  }

  const p = period ?? { from: iso(startOfMonth(today)), to: iso(endOfMonth(today)), label: "this month" };
  const ptx = within(tx, p);

  // --- biggest transactions
  if (/biggest|largest|highest|most expensive|top (\d+ )?(expense|purchase|transaction)/.test(q) && !/categor|where/.test(q)) {
    const list = ptx.filter((t) => t.type === "expense" && (!category || t.category_id === category.id)).sort((a, b) => b.amount - a.amount).slice(0, 5);
    if (!list.length) return { text: `No expenses found for ${p.label}.` };
    return {
      text: `Your largest expenses ${period ? p.label : "this month"}:`,
      rows: list.map((t) => ({ label: `${t.description} · ${fmtDate(t.transaction_date)}`, value: money(t.amount), color: data.categories.find((c) => c.id === t.category_id)?.color })),
    };
  }

  // --- spend on a category
  if (category) {
    const v = cents(ptx.filter((t) => t.category_id === category.id).reduce((s, t) => s + Number(t.amount), 0));
    const n = ptx.filter((t) => t.category_id === category.id).length;
    const total = totals(ptx).expense;
    return {
      text: `${category.kind === "income" ? "You received" : "You spent"} ${money(v)} on ${category.name} ${p.label} across ${n} transaction${n === 1 ? "" : "s"}${category.kind !== "income" && total ? `, ${Math.round((v / total) * 100)}% of your spending` : ""}.`,
    };
  }

  // --- where did I spend most / top categories
  if (/where|most|top|categor|break ?down|what did i spend on/.test(q)) {
    const cats = byCategory(ptx, data.categories);
    if (!cats.length) return { text: `No expenses recorded for ${p.label}.` };
    const total = cats.reduce((s, c) => s + c.value, 0);
    return {
      text: `${p.label[0].toUpperCase() + p.label.slice(1)} you spent the most on ${cats[0].name}: ${money(cats[0].value)} (${Math.round((cats[0].value / total) * 100)}% of ${money(total)}).`,
      rows: cats.slice(0, 6).map((c) => ({ label: c.name, value: `${money(c.value)} · ${Math.round((c.value / total) * 100)}%`, color: c.color })),
    };
  }

  // --- income / savings
  if (/earn|income|made|receive|salary/.test(q)) {
    const t = totals(ptx);
    return { text: `Your income ${p.label} was ${money(t.income)}.` };
  }
  if (/save|saving|net|left over|balance/.test(q)) {
    const t = totals(ptx);
    return { text: `${p.label[0].toUpperCase() + p.label.slice(1)}: income ${money(t.income)}, expenses ${money(t.expense)}, so you saved ${money(t.net)}${t.income > 0 ? ` (${Math.round((t.net / t.income) * 100)}% of income)` : ""}.` };
  }

  // --- total spending
  if (/spen|spent|expens|cost|paid|pay/.test(q) || period) {
    const t = totals(ptx);
    const n = ptx.filter((x) => x.type === "expense").length;
    return { text: `You spent ${money(t.expense)} ${p.label} across ${n} expense${n === 1 ? "" : "s"}. Income was ${money(t.income)}.` };
  }

  return {
    text: "I'm not sure how to answer that yet. I understand questions about spending, categories, income, savings, budgets, goals, bills and unusual spending. For example:",
    suggestions: SUGGESTED_QUESTIONS.slice(0, 5),
  };
}
