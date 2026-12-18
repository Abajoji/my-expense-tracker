"use client";
import { useEffect, useState } from "react";
import { createClient } from "./supabase/client";
import { fetchTransactions, errorMessage } from "./data";
import type { Budget, Debt, RecurringTransaction, SavingsGoal, Transaction } from "./types";
import { useApp } from "@/components/app-context";

type Key = "transactions" | "budgets" | "goals" | "recurring" | "debts";

export interface DataState {
  transactions: Transaction[];
  budgets: Budget[];
  goals: SavingsGoal[];
  recurring: RecurringTransaction[];
  debts: Debt[];
  loading: boolean;
  error: string;
}

const num = <T extends object>(rows: T[] | null, keys: string[]): T[] =>
  (rows ?? []).map((r) => {
    const o = { ...r } as Record<string, unknown>;
    for (const k of keys) if (o[k] !== null && o[k] !== undefined) o[k] = Number(o[k]);
    return o as T;
  });

/** Loads the signed-in user's data (RLS-scoped) and reloads whenever data changes. */
export function useData(keys: Key[]): DataState {
  const supabase = createClient();
  const { version } = useApp();
  const [state, setState] = useState<DataState>({ transactions: [], budgets: [], goals: [], recurring: [], debts: [], loading: true, error: "" });
  const sig = keys.join(",");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [transactions, budgets, goals, recurring, debts] = await Promise.all([
          keys.includes("transactions") ? fetchTransactions(supabase) : Promise.resolve([]),
          keys.includes("budgets")
            ? supabase.from("budgets").select("*").then(({ data, error }) => { if (error) throw error; return num<Budget>(data, ["amount"]); })
            : Promise.resolve([]),
          keys.includes("goals")
            ? supabase.from("savings_goals").select("*").order("created_at").then(({ data, error }) => { if (error) throw error; return num<SavingsGoal>(data, ["target_amount", "current_amount"]); })
            : Promise.resolve([]),
          keys.includes("recurring")
            ? supabase.from("recurring_transactions").select("*").order("next_due_date").then(({ data, error }) => { if (error) throw error; return num<RecurringTransaction>(data, ["amount"]); })
            : Promise.resolve([]),
          keys.includes("debts")
            ? supabase.from("debts").select("*").order("created_at").then(({ data, error }) => { if (error) throw error; return num<Debt>(data, ["balance", "apr", "min_payment"]); })
            : Promise.resolve([]),
        ]);
        if (!cancelled) setState({ transactions, budgets, goals, recurring, debts, loading: false, error: "" });
      } catch (e) {
        if (!cancelled) setState((s) => ({ ...s, loading: false, error: errorMessage(e) }));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, sig]);

  return state;
}
