"use client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { QUICK_PICK_CATEGORIES, COLOR_CHOICES, type Category, type TxType } from "@/lib/types";
import { Input, Select } from "./ui";

/**
 * Category dropdown value encoding:
 *   ""               -> Uncategorized
 *   "<uuid>"         -> existing category
 *   "quick:<name>"   -> quick-pick suggestion, created on save
 *   "new"            -> custom name typed by the user, created on save
 */
export function CategorySelect({
  value, onChange, newName, onNewName, categories, type,
}: {
  value: string;
  onChange: (v: string) => void;
  newName: string;
  onNewName: (v: string) => void;
  categories: Category[];
  type: TxType;
}) {
  const usable = categories.filter((c) => c.kind === "both" || c.kind === type);
  const have = new Set(categories.map((c) => c.name.toLowerCase()));
  const quick = type === "expense" ? QUICK_PICK_CATEGORIES.filter((q) => !have.has(q.name.toLowerCase())) : [];
  return (
    <div className="space-y-2">
      <Select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Category">
        <option value="">Uncategorized</option>
        {usable.length > 0 && (
          <optgroup label="Your categories">
            {usable.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </optgroup>
        )}
        {quick.length > 0 && (
          <optgroup label="Suggested">
            {quick.map((q) => <option key={q.name} value={`quick:${q.name}`}>{q.name}</option>)}
          </optgroup>
        )}
        <option value="new">+ New category…</option>
      </Select>
      {value === "new" && (
        <Input autoFocus placeholder="Category name" maxLength={50} value={newName} onChange={(e) => onNewName(e.target.value)} aria-label="New category name" />
      )}
    </div>
  );
}

/** Turns the dropdown value into a category id, creating the category if the user picked a new one. */
export async function resolveCategory(
  supabase: SupabaseClient,
  userId: string,
  value: string,
  newName: string,
  categories: Category[],
  type: TxType,
): Promise<{ id: string | null; created: boolean; error?: string }> {
  if (!value) return { id: null, created: false };
  if (!value.startsWith("quick:") && value !== "new") return { id: value, created: false };
  const name = (value === "new" ? newName : value.slice(6)).trim();
  if (!name) return { id: null, created: false, error: "Enter a name for the new category" };
  if (name.length > 50) return { id: null, created: false, error: "Category name is too long" };
  const existing = categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
  if (existing) return { id: existing.id, created: false };
  const quick = QUICK_PICK_CATEGORIES.find((q) => q.name === name);
  const { data, error } = await supabase
    .from("categories")
    .insert({ user_id: userId, name, kind: quick?.kind ?? type, color: quick?.color ?? COLOR_CHOICES[categories.length % COLOR_CHOICES.length] })
    .select("id")
    .single();
  if (error) {
    // Created meanwhile on another device: reuse it.
    if (error.code === "23505") {
      const { data: row } = await supabase.from("categories").select("id").ilike("name", name).maybeSingle();
      if (row) return { id: row.id, created: false };
    }
    return { id: null, created: false, error: error.message };
  }
  return { id: data.id, created: true };
}
