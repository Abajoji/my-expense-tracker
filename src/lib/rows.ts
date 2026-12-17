import type { Category, Transaction } from "./types";
import type { Row } from "./export";

export const TX_HEADERS = ["Transaction ID", "Date", "Type", "Description", "Category", "Amount", "Currency", "Payment method", "Notes", "Created", "Updated"];

export function transactionRows(txs: Transaction[], categories: Category[], currency: string): Row[] {
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  return txs.map((t) => ({
    "Transaction ID": t.id,
    Date: t.transaction_date,
    Type: t.type === "income" ? "Income" : "Expense",
    Description: t.description,
    Category: t.category_id ? cat.get(t.category_id) ?? "" : "Uncategorized",
    Amount: Number(t.amount),
    Currency: currency,
    "Payment method": t.payment_method ?? "",
    Notes: t.notes ?? "",
    Created: t.created_at,
    Updated: t.updated_at,
  }));
}
