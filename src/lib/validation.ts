import { z } from "zod";

const money = z
  .string()
  .trim()
  .min(1, "Enter an amount")
  .regex(/^\d{1,10}(\.\d{1,2})?$/, "Use a positive number with up to 2 decimals")
  .transform(Number)
  .refine((n) => n > 0, "Amount must be greater than 0");

const moneyOrZero = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, "Use a number with up to 2 decimals")
  .transform(Number);

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a valid date");
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .transform((s) => (s === "" ? null : s));

export const transactionSchema = z.object({
  type: z.enum(["income", "expense"]),
  amount: money,
  category_id: z.string().uuid().nullable(),
  description: z.string().trim().min(1, "Add a description").max(200),
  transaction_date: isoDate,
  payment_method: optText(50),
  notes: optText(1000),
});

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(50),
  kind: z.enum(["expense", "income", "both"]),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

export const budgetSchema = z.object({
  category_id: z.string().uuid().nullable(),
  amount: money,
});

export const goalSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a goal name").max(80),
    target_amount: money,
    current_amount: moneyOrZero,
    target_date: z.string().transform((s) => (s ? s : null)).pipe(isoDate.nullable()),
    description: optText(1000),
  });

export const debtSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(80),
  kind: z.enum(["credit_card", "emi", "loan", "other"]),
  balance: moneyOrZero,
  apr: z.string().trim().regex(/^\d{1,3}(\.\d{1,3})?$/, "Enter the yearly interest rate, e.g. 36 or 13.5").transform(Number).refine((n) => n <= 100, "Rate must be 100% or less"),
  min_payment: moneyOrZero,
  due_day: z.string().trim().transform((s) => (s ? Number(s) : null)).pipe(z.number().int().min(1, "Day must be 1–31").max(31, "Day must be 1–31").nullable()),
  remind_days: z.string().trim().transform((s) => (s ? Number(s) : 1)).pipe(z.number().int().min(0, "Remind 0–10 days before").max(10, "Remind 0–10 days before")),
  notes: optText(1000),
});

export const recurringSchema = z
  .object({
    type: z.enum(["income", "expense"]),
    amount: money,
    category_id: z.string().uuid().nullable(),
    description: z.string().trim().min(1, "Add a description").max(200),
    payment_method: optText(50),
    notes: optText(1000),
    frequency: z.enum(["weekly", "biweekly", "monthly", "quarterly", "annually"]),
    start_date: isoDate,
    end_date: z.string().transform((s) => (s ? s : null)).pipe(isoDate.nullable()),
  })
  .refine((v) => !v.end_date || v.end_date >= v.start_date, { message: "End date must be after start date", path: ["end_date"] });

export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(72, "Use at most 72 characters")
  .regex(/[A-Za-z]/, "Include a letter")
  .regex(/[0-9]/, "Include a number");

export const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email");

export function firstError(err: z.ZodError): string {
  return err.issues[0]?.message ?? "Invalid input";
}
