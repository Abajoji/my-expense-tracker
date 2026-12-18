export type TxType = "income" | "expense";
export type CategoryKind = "expense" | "income" | "both";
export type Frequency = "weekly" | "biweekly" | "monthly" | "quarterly" | "annually";

export interface Category {
  id: string;
  user_id: string;
  name: string;
  kind: CategoryKind;
  color: string;
  created_at: string;
  updated_at: string;
}

export interface Transaction {
  id: string;
  user_id: string;
  type: TxType;
  amount: number;
  category_id: string | null;
  description: string;
  transaction_date: string; // yyyy-MM-dd
  payment_method: string | null;
  notes: string | null;
  recurring_id: string | null;
  receipt_path?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Budget {
  id: string;
  user_id: string;
  category_id: string | null;
  amount: number;
  created_at: string;
  updated_at: string;
}

export interface SavingsGoal {
  id: string;
  user_id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  target_date: string | null;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecurringTransaction {
  id: string;
  user_id: string;
  type: TxType;
  amount: number;
  category_id: string | null;
  description: string;
  payment_method: string | null;
  notes: string | null;
  frequency: Frequency;
  start_date: string;
  next_due_date: string;
  end_date: string | null;
  is_active: boolean;
  last_recorded_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserSettings {
  user_id: string;
  currency: string;
  date_format: string;
  theme: "light" | "dark" | "system";
  payoff_extra?: number | string;
  payoff_strategy?: "avalanche" | "snowball";
  monthly_email?: boolean;
  split_needs?: number;
  split_wants?: number;
  split_savings?: number;
  cash_savings?: number | string | null;
  risk_level?: "low" | "medium" | "high" | null;
  invest_years?: number | null;
  payday_day?: number | null;
  pay_frequency?: "monthly" | "twice_monthly" | "biweekly" | "weekly" | null;
  payday_day2?: number | null;
  pay_weekday?: number | null;
  pay_anchor?: string | null;
  monthly_income?: number | string | null;
  onboarded_at?: string | null;
  morning_checkin?: boolean;
}

export type DebtKind = "credit_card" | "emi" | "loan" | "other";
export const DEBT_KIND_LABELS: Record<DebtKind, string> = { credit_card: "Credit card", emi: "EMI", loan: "Loan", other: "Other" };

export interface Debt {
  id: string;
  user_id: string;
  name: string;
  kind: DebtKind;
  balance: number;
  apr: number;
  min_payment: number;
  due_day: number | null;
  remind_days?: number; // days before the due day for a heads-up alert (0 = only on the day)
  last_paid_on?: string | null; // yyyy-MM-dd, set by "Mark paid"
  notes: string | null;
  created_at: string;
}

export interface Profile {
  id: string;
  email: string | null;
  display_name: string | null;
}

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  weekly: "Weekly",
  biweekly: "Every 2 weeks",
  monthly: "Monthly",
  quarterly: "Quarterly",
  annually: "Annually",
};

/** Shown first in the category dropdown; created only when the user picks one. */
export const QUICK_PICK_CATEGORIES: { name: string; kind: CategoryKind; color: string }[] = [
  { name: "Credit card bill", kind: "expense", color: "#257de0" },
  { name: "Rent", kind: "expense", color: "#00b894" },
  { name: "Groceries", kind: "expense", color: "#f47230" },
  { name: "EMIs", kind: "expense", color: "#6a4ce2" },
  { name: "Personal expenses", kind: "expense", color: "#ee7fac" },
];

export const CATEGORY_SUGGESTIONS: { name: string; kind: CategoryKind; color: string }[] = [
  ...QUICK_PICK_CATEGORIES,
  { name: "Food", kind: "expense", color: "#f2a600" },
  { name: "Transportation", kind: "expense", color: "#0e7490" },
  { name: "Shopping", kind: "expense", color: "#be185d" },
  { name: "Entertainment", kind: "expense", color: "#008a17" },
  { name: "Healthcare", kind: "expense", color: "#ec4647" },
  { name: "Insurance", kind: "expense", color: "#64748b" },
  { name: "Utilities", kind: "expense", color: "#a16207" },
  { name: "Travel", kind: "expense", color: "#0891b2" },
  { name: "Education", kind: "expense", color: "#7c3aed" },
  { name: "Subscriptions", kind: "expense", color: "#9333ea" },
  { name: "Other", kind: "both", color: "#78716c" },
];

export const CURRENCIES = [
  "USD", "EUR", "GBP", "INR", "CAD", "AUD", "JPY", "CNY", "CHF", "SGD", "AED", "MXN", "BRL", "ZAR", "NZD", "HKD", "SEK", "NOK", "DKK", "KRW",
];

export const COLOR_CHOICES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647", "#0e7490", "#a16207", "#be185d", "#78716c"];

export const DATE_FORMATS = ["MM/dd/yyyy", "dd/MM/yyyy", "yyyy-MM-dd", "MMM d, yyyy", "d MMM yyyy"];
