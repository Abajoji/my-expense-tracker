"use client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Transaction } from "./types";
import type { DateRange } from "./periods";

const PAGE = 1000;

/** Fetch every transaction in a date range, paging past the 1000-row API limit. */
export async function fetchTransactions(
  supabase: SupabaseClient,
  range?: DateRange,
): Promise<Transaction[]> {
  const out: Transaction[] = [];
  for (let page = 0; page < 500; page++) {
    let q = supabase
      .from("transactions")
      .select("*")
      .order("transaction_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (range) q = q.gte("transaction_date", range.from).lte("transaction_date", range.to);
    const { data, error } = await q;
    if (error) throw error;
    const rows = (data ?? []).map((r) => ({ ...r, amount: Number(r.amount) })) as Transaction[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

export function errorMessage(e: unknown): string {
  if (!e) return "Something went wrong";
  if (typeof e === "string") return e;
  const anyE = e as { message?: string; code?: string };
  if (anyE.code === "23505") return "That already exists.";
  if (anyE.code === "23514") return "Some values are not allowed. Please check the form.";
  if (anyE.code === "42501") return "You don't have permission to do that.";
  return anyE.message ?? "Something went wrong";
}
