/**
 * Tools the AI assistant can call. Each one is a pure calculation over ONE user's records (already
 * loaded with their own session, so RLS applies). None of them write anything: "propose_*" tools only
 * prepare an action card that the user must tap to confirm in the app.
 */
import { addMonths, endOfMonth, format, parseISO, startOfMonth, subMonths, isValid } from "date-fns";
import type { Budget, Category, Debt, RecurringTransaction, SavingsGoal, Transaction } from "./types";
import type { AssistantAction } from "./assistant-shared";
import { byCategory, totals } from "./calc";
import { cents } from "./format";
import { savingsTrend } from "./forecast";
import { simulatePayoff, type Strategy } from "./payoff";
import { iso } from "./periods";
import { guessCategory, merchantMemory, type DraftTx } from "./quick-add";

export interface ToolData {
  transactions: Transaction[];
  categories: Category[];
  budgets: Budget[];
  goals: SavingsGoal[];
  recurring: RecurringTransaction[];
  debts: Debt[];
  currency: string;
}

export interface ToolState {
  action?: AssistantAction;
  suggestions?: string[];
}

type Args = Record<string, unknown>;
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const numArg = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
const isoArg = (v: unknown) => {
  const s = str(v, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && isValid(parseISO(s)) ? s : null;
};

function findCategory(d: ToolData, name: string) {
  const n = name.toLowerCase();
  if (!n) return null;
  return d.categories.find((c) => c.name.toLowerCase() === n) ?? d.categories.find((c) => c.name.toLowerCase().includes(n) || n.includes(c.name.toLowerCase())) ?? null;
}

/** Average monthly spend per category over the last 3 complete months. */
function categoryAverages(d: ToolData, today: Date, months = 3) {
  const from = iso(startOfMonth(subMonths(today, months)));
  const to = iso(endOfMonth(subMonths(today, 1)));
  const tx = d.transactions.filter((t) => t.transaction_date >= from && t.transaction_date <= to);
  return byCategory(tx, d.categories).map((c) => ({ id: c.id, name: c.name, avg_per_month: cents(c.value / months) }));
}

/** Months to reach `target` saving `monthly` with `annualReturn` % growth, starting from `start`. */
export function monthsToTarget(target: number, monthly: number, start = 0, annualReturn = 0): number | null {
  const r = annualReturn / 1200;
  let bal = start;
  for (let m = 0; m <= 1200; m++) {
    if (bal >= target) return m;
    bal = bal * (1 + r) + monthly;
  }
  return null;
}

/** Monthly amount needed to reach `target` in `months` with `annualReturn` % growth, starting from `start`. */
export function monthlyNeeded(target: number, months: number, start = 0, annualReturn = 0): number {
  const r = annualReturn / 1200;
  const grownStart = start * Math.pow(1 + r, months);
  const remaining = target - grownStart;
  if (remaining <= 0) return 0;
  const factor = r === 0 ? months : (Math.pow(1 + r, months) - 1) / r;
  return cents(remaining / factor);
}

export const TOOL_DECLARATIONS = [
  {
    name: "spending_summary",
    description: "Totals of income and spending for a date range, broken down by category and by month. Use for any 'how much did I spend/earn' question.",
    parameters: {
      type: "OBJECT",
      properties: {
        from: { type: "STRING", description: "Start date yyyy-MM-dd" },
        to: { type: "STRING", description: "End date yyyy-MM-dd" },
        category: { type: "STRING", description: "Optional category name to focus on" },
      },
      required: ["from", "to"],
    },
  },
  {
    name: "search_transactions",
    description: "Find individual transactions by text in the description, category, type, date range or minimum amount. Returns up to 25 matches, largest first, plus the total of all matches.",
    parameters: {
      type: "OBJECT",
      properties: {
        text: { type: "STRING", description: "Words to look for in the description or notes" },
        category: { type: "STRING" },
        type: { type: "STRING", enum: ["expense", "income"] },
        from: { type: "STRING", description: "yyyy-MM-dd" },
        to: { type: "STRING", description: "yyyy-MM-dd" },
        min_amount: { type: "NUMBER" },
      },
    },
  },
  {
    name: "plan_target",
    description: "Builds a plan to reach a money target: needed per month for several timelines, how long at the user's current savings pace, the gap, and which spending categories could close it. Use for any 'I want to build/save X' question.",
    parameters: {
      type: "OBJECT",
      properties: {
        target_amount: { type: "NUMBER", description: "Target in the user's app currency (convert first if the user named another currency, and say you did)" },
        months: { type: "NUMBER", description: "Months until the target date, if the user gave one" },
        current_savings: { type: "NUMBER", description: "Money already put aside for this target, if the user said" },
        expected_annual_return_percent: { type: "NUMBER", description: "Only if the user chose one; 0 for a savings account / cash" },
      },
      required: ["target_amount"],
    },
  },
  {
    name: "what_if",
    description: "Scenario: what happens to monthly savings (and optionally time to a target) if the user cuts spending in some categories by a percent, cuts a fixed amount, or adds extra income.",
    parameters: {
      type: "OBJECT",
      properties: {
        cuts: {
          type: "ARRAY",
          items: { type: "OBJECT", properties: { category: { type: "STRING" }, percent: { type: "NUMBER" }, amount: { type: "NUMBER" } }, required: ["category"] },
        },
        extra_income_per_month: { type: "NUMBER" },
        target_amount: { type: "NUMBER" },
        current_savings: { type: "NUMBER" },
      },
    },
  },
  {
    name: "debt_payoff",
    description: "Simulates paying off the user's debts (cards, EMIs, loans) with an extra monthly payment using avalanche (highest rate first) or snowball (smallest balance first), compared with minimums only.",
    parameters: {
      type: "OBJECT",
      properties: {
        extra_per_month: { type: "NUMBER" },
        strategy: { type: "STRING", enum: ["avalanche", "snowball"] },
      },
    },
  },
  {
    name: "budget_suggestions",
    description: "Suggested monthly budgets per category from the last 3 complete months of spending, next to any existing budgets.",
    parameters: { type: "OBJECT", properties: { trim_percent: { type: "NUMBER", description: "How much below the average to aim for, default 10" } } },
  },
  {
    name: "propose_goal",
    description: "Shows the user a 'Create goal' button for a savings goal. Nothing is saved unless the user taps it. Call at most once, after the plan is clear.",
    parameters: {
      type: "OBJECT",
      properties: { name: { type: "STRING" }, target_amount: { type: "NUMBER" }, target_date: { type: "STRING", description: "yyyy-MM-dd or empty" } },
      required: ["name", "target_amount"],
    },
  },
  {
    name: "propose_budget",
    description: "Shows the user a 'Set budget' button for a monthly budget on one category (or the overall budget when category is empty). Nothing is saved unless the user taps it. Call at most once.",
    parameters: {
      type: "OBJECT",
      properties: { category: { type: "STRING", description: "Existing category name, or empty for overall" }, amount: { type: "NUMBER" } },
      required: ["amount"],
    },
  },
  {
    name: "propose_transactions",
    description: "When the user tells you about money they spent or received (any language or Hinglish, e.g. 'chai 20 aur auto 80', 'got salary 50k'), call this once with one item per purchase. The app shows editable cards and saves nothing until the user taps Save.",
    parameters: {
      type: "OBJECT",
      properties: {
        items: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              type: { type: "STRING", enum: ["expense", "income"] },
              amount: { type: "NUMBER" },
              description: { type: "STRING", description: "Short merchant or item, e.g. Swiggy, Petrol, Salary" },
              category: { type: "STRING", description: "Best existing category name of the user, or a short new one like Food, Transportation" },
              date: { type: "STRING", description: "yyyy-MM-dd; today unless the user said otherwise" },
              payment_method: { type: "STRING", description: "UPI, Cash, Credit card, Debit card, Bank transfer, or empty" },
            },
            required: ["type", "amount", "description"],
          },
        },
      },
      required: ["items"],
    },
  },
  {
    name: "suggest_followups",
    description: "Up to 3 short follow-up questions the user might tap next.",
    parameters: { type: "OBJECT", properties: { questions: { type: "ARRAY", items: { type: "STRING" } } }, required: ["questions"] },
  },
];

export function runTool(name: string, args: Args, d: ToolData, today: Date, state: ToolState): unknown {
  const trend = savingsTrend(d.transactions, d.categories, today);
  const pace = trend.current?.avgNet ?? null;

  switch (name) {
    case "spending_summary": {
      const from = isoArg(args.from) ?? iso(startOfMonth(today));
      const to = isoArg(args.to) ?? iso(today);
      const cat = str(args.category) ? findCategory(d, str(args.category)) : null;
      if (str(args.category) && !cat) return { error: `No category called "${str(args.category)}". Categories: ${d.categories.map((c) => c.name).join(", ")}` };
      let tx = d.transactions.filter((t) => t.transaction_date >= from && t.transaction_date <= to);
      if (cat) tx = tx.filter((t) => t.category_id === cat.id);
      const t = totals(tx);
      const months = new Map<string, { income: number; spending: number }>();
      for (const x of tx) {
        const k = x.transaction_date.slice(0, 7);
        const m = months.get(k) ?? { income: 0, spending: 0 };
        if (x.type === "income") m.income += Number(x.amount); else m.spending += Number(x.amount);
        months.set(k, m);
      }
      return {
        from, to, category: cat?.name ?? "all", transactions: tx.length, income: t.income, spending: t.expense, saved: t.net,
        by_category: byCategory(tx, d.categories).slice(0, 12).map((c) => ({ category: c.name, spent: c.value })),
        by_month: [...months.entries()].sort().map(([month, m]) => ({ month, income: cents(m.income), spending: cents(m.spending) })),
      };
    }

    case "search_transactions": {
      const text = str(args.text, 80).toLowerCase();
      const cat = str(args.category) ? findCategory(d, str(args.category)) : null;
      const from = isoArg(args.from);
      const to = isoArg(args.to);
      const min = numArg(args.min_amount);
      const type = args.type === "income" || args.type === "expense" ? args.type : null;
      const names = new Map(d.categories.map((c) => [c.id, c.name]));
      const hits = d.transactions.filter((t) =>
        (!text || `${t.description} ${t.notes ?? ""} ${t.payment_method ?? ""}`.toLowerCase().includes(text)) &&
        (!cat || t.category_id === cat.id) && (!from || t.transaction_date >= from) && (!to || t.transaction_date <= to) &&
        (min === null || Number(t.amount) >= min) && (!type || t.type === type));
      const sum = totals(hits);
      return {
        matches: hits.length, total_spending: sum.expense, total_income: sum.income,
        largest: [...hits].sort((a, b) => Number(b.amount) - Number(a.amount)).slice(0, 25).map((t) => ({
          date: t.transaction_date, description: t.description.slice(0, 60), type: t.type, amount: Number(t.amount), category: (t.category_id && names.get(t.category_id)) || "Uncategorized",
        })),
      };
    }

    case "plan_target": {
      const target = numArg(args.target_amount);
      if (!target || target <= 0 || target >= 1e10) return { error: "target_amount must be a positive number" };
      const start = Math.max(0, numArg(args.current_savings) ?? 0);
      const ret = Math.min(30, Math.max(0, numArg(args.expected_annual_return_percent) ?? 0));
      const months = numArg(args.months);
      const timelines = [...new Set([months && months > 0 ? Math.round(months) : null, 12, 24, 36, 60].filter((m): m is number => !!m && m <= 600))].sort((a, b) => a - b);
      const atPace = pace && pace > 0 ? monthsToTarget(target, pace, start, ret) : null;
      const spend = categoryAverages(d, today);
      const income = trend.current?.avgIncome ?? null;
      return {
        currency: d.currency,
        target, already_saved: start, assumed_annual_return_percent: ret,
        current_pace: trend.current
          ? { avg_income: trend.current.avgIncome, avg_spending: trend.current.avgExpense, avg_saved_per_month: pace, savings_rate_percent: income ? Math.round(((pace ?? 0) / income) * 100) : null, months_measured: trend.current.months }
          : "no complete month of data yet: ask the user for monthly income and spending",
        at_current_pace: atPace === null ? (pace !== null && pace <= 0 ? "never: spending is at or above income" : "unknown") : { months: atPace, reached_by: format(addMonths(today, atPace), "MMMM yyyy") },
        timelines: timelines.map((m) => {
          const need = monthlyNeeded(target, m, start, ret);
          return { months: m, by: format(endOfMonth(addMonths(today, m)), "yyyy-MM-dd"), needed_per_month: need, gap_vs_current_pace: pace !== null ? cents(need - Math.max(0, pace)) : null, share_of_income_percent: income ? Math.round((need / income) * 100) : null };
        }),
        biggest_spending_categories_avg_per_month: spend.slice(0, 8),
        debts_total: cents(d.debts.reduce((s, x) => s + Number(x.balance), 0)),
        existing_goals: d.goals.map((g) => ({ name: g.name, target: g.target_amount, saved: g.current_amount })),
      };
    }

    case "what_if": {
      const spend = categoryAverages(d, today);
      const cuts = Array.isArray(args.cuts) ? (args.cuts as Args[]).slice(0, 10) : [];
      const applied: { category: string; avg_per_month: number; cut_per_month: number }[] = [];
      const unknown: string[] = [];
      for (const c of cuts) {
        const name = str(c.category);
        const cat = findCategory(d, name);
        const row = cat ? spend.find((s) => s.id === cat.id) : null;
        if (!cat) { unknown.push(name); continue; }
        const avg = row?.avg_per_month ?? 0;
        const pct = numArg(c.percent);
        const amt = numArg(c.amount);
        const cut = cents(Math.min(avg, Math.max(0, amt ?? (pct !== null ? (avg * Math.min(100, pct)) / 100 : 0))));
        applied.push({ category: cat.name, avg_per_month: avg, cut_per_month: cut });
      }
      const extra = Math.max(0, numArg(args.extra_income_per_month) ?? 0);
      const saved = cents(applied.reduce((s, a) => s + a.cut_per_month, 0) + extra);
      const newPace = pace === null ? null : cents(pace + saved);
      const target = numArg(args.target_amount);
      const start = Math.max(0, numArg(args.current_savings) ?? 0);
      const before = target && pace && pace > 0 ? monthsToTarget(target, pace, start) : null;
      const after = target && newPace && newPace > 0 ? monthsToTarget(target, newPace, start) : null;
      return {
        cuts: applied, unknown_categories: unknown, extra_income_per_month: extra, extra_saved_per_month: saved,
        saved_per_month_now: pace, saved_per_month_after: newPace, extra_saved_per_year: cents(saved * 12),
        ...(target ? { target, months_to_target_now: before, months_to_target_after: after } : {}),
      };
    }

    case "debt_payoff": {
      if (!d.debts.length) return { error: "The user has not entered any debts. They can add them on the Payoff page." };
      const extra = Math.max(0, numArg(args.extra_per_month) ?? 0);
      const strategy: Strategy = args.strategy === "snowball" ? "snowball" : "avalanche";
      const base = simulatePayoff(d.debts, 0, strategy, false);
      const plan = simulatePayoff(d.debts, extra, strategy);
      const when = (m: number | null) => (m === null ? "not within 50 years" : format(addMonths(today, m), "MMMM yyyy"));
      return {
        strategy, extra_per_month: extra, monthly_total: plan.monthlyBudget,
        minimums_only: { months: base.months, debt_free_by: when(base.months), total_interest: base.totalInterest },
        with_plan: { months: plan.months, debt_free_by: when(plan.months), total_interest: plan.totalInterest, interest_saved: cents(base.totalInterest - plan.totalInterest) },
        order: plan.debts.sort((a, b) => a.order - b.order).map((x) => ({ name: x.name, paid_off: when(x.payoffMonth), interest: x.interest })),
        minimums_not_covering_interest: plan.underwater,
      };
    }

    case "budget_suggestions": {
      const trim = Math.min(50, Math.max(0, numArg(args.trim_percent) ?? 10));
      const spend = categoryAverages(d, today);
      const existing = new Map(d.budgets.map((b) => [b.category_id ?? "", Number(b.amount)]));
      const round = (n: number) => (n >= 1000 ? Math.round(n / 100) * 100 : n >= 100 ? Math.round(n / 10) * 10 : Math.round(n));
      return {
        based_on: "average of the last 3 complete months",
        suggestions: spend.filter((s) => s.avg_per_month > 0).slice(0, 12).map((s) => ({ category: s.name, avg_per_month: s.avg_per_month, suggested_budget: round(s.avg_per_month * (1 - trim / 100)), current_budget: existing.get(s.id ?? "") ?? null })),
        overall_budget: existing.get("") ?? null,
      };
    }

    case "propose_goal": {
      const amount = numArg(args.target_amount);
      if (!amount || amount <= 0 || amount >= 1e10) return { error: "target_amount must be a positive number" };
      const date = isoArg(args.target_date);
      state.action = { type: "create_goal", name: str(args.name, 80) || "Savings goal", target_amount: cents(amount), target_date: date && date > iso(today) ? date : null };
      return { ok: true, note: "A Create goal button is shown. It is NOT created until the user taps it. Tell them to tap it if they want it." };
    }

    case "propose_budget": {
      const amount = numArg(args.amount);
      if (!amount || amount <= 0 || amount >= 1e10) return { error: "amount must be a positive number" };
      const name = str(args.category);
      const cat = name ? findCategory(d, name) : null;
      if (name && !cat) return { error: `No category called "${name}". Categories: ${d.categories.map((c) => c.name).join(", ")}` };
      state.action = { type: "set_budget", category_id: cat?.id ?? null, category_name: cat?.name ?? "Overall monthly budget", amount: cents(amount) };
      return { ok: true, note: "A Set budget button is shown. It is NOT saved until the user taps it." };
    }

    case "propose_transactions": {
      const raw = Array.isArray(args.items) ? (args.items as Args[]).slice(0, 20) : [];
      const memory = merchantMemory(d.transactions);
      const todayIso = iso(today);
      const items: DraftTx[] = [];
      for (const it of raw) {
        const amount = numArg(it.amount);
        const description = str(it.description, 200);
        if (!amount || amount <= 0 || amount >= 1e10 || !description) continue;
        const type = it.type === "income" ? "income" : "expense";
        const date = isoArg(it.date);
        const named = str(it.category, 50);
        const existing = named ? d.categories.find((c) => c.name.toLowerCase() === named.toLowerCase() && (c.kind === "both" || c.kind === type)) : null;
        const guess = guessCategory(description, type, d.categories, memory);
        const cat = guess.category_id ? guess : existing ? { category_id: existing.id, new_category: null } : named ? { category_id: null, new_category: { name: named, kind: type, color: "#78716c" } as DraftTx["new_category"] } : guess;
        items.push({ type, amount: cents(amount), description, ...cat, transaction_date: date && date <= todayIso ? date : todayIso, payment_method: str(it.payment_method, 50) || null });
      }
      if (!items.length) return { error: "No valid items (each needs an amount and a description)" };
      state.action = { type: "add_transactions", items };
      return { ok: true, note: "Editable cards are shown. NOTHING is saved until the user taps Save. Briefly list what you understood." };
    }

    case "suggest_followups": {
      const qs = Array.isArray(args.questions) ? args.questions.filter((q): q is string => typeof q === "string").map((q) => q.slice(0, 120)).slice(0, 3) : [];
      state.suggestions = qs;
      return { ok: true };
    }
  }
  return { error: `Unknown tool ${name}` };
}
