import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Budget, Category, Debt, RecurringTransaction, SavingsGoal, Transaction } from "./types";

const num = <T,>(rows: unknown[] | null, keys: string[]) =>
  (rows ?? []).map((r) => {
    const o = { ...(r as Record<string, unknown>) };
    for (const k of keys) if (o[k] != null) o[k] = Number(o[k]);
    return o as T;
  });

export interface UserData {
  transactions: Transaction[];
  categories: Category[];
  budgets: Budget[];
  goals: SavingsGoal[];
  recurring: RecurringTransaction[];
  debts: Debt[];
  currency: string;
}

/**
 * Loads one user's records. With the user's own session RLS scopes every query; with the
 * server-only secret client (cron) every query is explicitly filtered by user_id.
 */
export async function loadUserData(supabase: SupabaseClient, userId: string): Promise<UserData> {
  const transactions: Transaction[] = [];
  for (let page = 0; page < 200; page++) {
    const { data, error } = await supabase.from("transactions").select("*").eq("user_id", userId)
      .order("transaction_date", { ascending: false }).order("id").range(page * 1000, page * 1000 + 999);
    if (error) throw error;
    transactions.push(...num<Transaction>(data, ["amount"]));
    if ((data ?? []).length < 1000) break;
  }
  const [cats, budgets, goals, recurring, settings, debtsRes] = await Promise.all([
    supabase.from("categories").select("*").eq("user_id", userId),
    supabase.from("budgets").select("*").eq("user_id", userId),
    supabase.from("savings_goals").select("*").eq("user_id", userId),
    supabase.from("recurring_transactions").select("*").eq("user_id", userId),
    supabase.from("user_settings").select("currency").eq("user_id", userId).maybeSingle(),
    supabase.from("debts").select("*").eq("user_id", userId),
  ]);
  for (const r of [cats, budgets, goals, recurring, settings]) if (r.error) throw r.error;
  return {
    transactions,
    categories: (cats.data ?? []) as Category[],
    budgets: num<Budget>(budgets.data, ["amount"]),
    goals: num<SavingsGoal>(goals.data, ["target_amount", "current_amount"]),
    recurring: num<RecurringTransaction>(recurring.data, ["amount"]),
    debts: debtsRes.error ? [] : num<Debt>(debtsRes.data, ["balance", "apr", "min_payment"]),
    currency: settings.data?.currency ?? "USD",
  };
}
