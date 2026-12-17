import { NextResponse, type NextRequest } from "next/server";
import { parseISO, isValid } from "date-fns";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { answer } from "@/lib/assistant";
import type { Budget, Category, RecurringTransaction, SavingsGoal, Transaction } from "@/lib/types";

const body = z.object({
  question: z.string().trim().min(1).max(300),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const num = <T,>(rows: unknown[] | null, keys: string[]) =>
  (rows ?? []).map((r) => {
    const o = { ...(r as Record<string, unknown>) };
    for (const k of keys) if (o[k] != null) o[k] = Number(o[k]);
    return o as T;
  });

export async function POST(request: NextRequest) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ask a question (up to 300 characters)." }, { status: 400 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });

  // All queries run as the user, so RLS limits them to the user's own rows.
  const transactions: Transaction[] = [];
  for (let page = 0; page < 200; page++) {
    const { data, error } = await supabase.from("transactions").select("*").order("transaction_date", { ascending: false }).order("id").range(page * 1000, page * 1000 + 999);
    if (error) return NextResponse.json({ error: "Could not load your data." }, { status: 500 });
    transactions.push(...num<Transaction>(data, ["amount"]));
    if ((data ?? []).length < 1000) break;
  }
  const [cats, budgets, goals, recurring, settings] = await Promise.all([
    supabase.from("categories").select("*"),
    supabase.from("budgets").select("*"),
    supabase.from("savings_goals").select("*"),
    supabase.from("recurring_transactions").select("*"),
    supabase.from("user_settings").select("currency").maybeSingle(),
  ]);

  let today = new Date();
  if (parsed.data.today) {
    const d = parseISO(parsed.data.today);
    if (isValid(d)) today = d;
  }

  const result = answer(
    parsed.data.question,
    {
      transactions,
      categories: (cats.data ?? []) as Category[],
      budgets: num<Budget>(budgets.data, ["amount"]),
      goals: num<SavingsGoal>(goals.data, ["target_amount", "current_amount"]),
      recurring: num<RecurringTransaction>(recurring.data, ["amount"]),
      currency: settings.data?.currency ?? "USD",
    },
    today,
  );
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
