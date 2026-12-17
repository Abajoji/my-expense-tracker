"use client";
import { useMemo, useState } from "react";
import { Pencil, Plus, Tags, Trash2, Check } from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Alert, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Segmented, cx } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import { categorySchema, firstError } from "@/lib/validation";
import { errorMessage } from "@/lib/data";
import { CATEGORY_SUGGESTIONS, COLOR_CHOICES, type Category, type CategoryKind } from "@/lib/types";

export default function CategoriesPage() {
  const supabase = createClient();
  const { categories, refreshCategories, userId, notifyChange } = useApp();
  const toast = useToast();
  const [editing, setEditing] = useState<Category | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<CategoryKind>("expense");
  const [color, setColor] = useState(COLOR_CHOICES[0]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);

  const existing = useMemo(() => new Set(categories.map((c) => c.name.toLowerCase())), [categories]);
  const suggestions = CATEGORY_SUGGESTIONS.filter((s) => !existing.has(s.name.toLowerCase()));

  function openForm(c?: Category) {
    setError("");
    if (c) {
      setEditing(c);
      setName(c.name);
      setKind(c.kind);
      setColor(c.color);
    } else {
      setCreating(true);
      setName("");
      setKind("expense");
      setColor(COLOR_CHOICES[categories.length % COLOR_CHOICES.length]);
    }
  }
  const close = () => {
    setEditing(null);
    setCreating(false);
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const parsed = categorySchema.safeParse({ name, kind, color });
    if (!parsed.success) return setError(firstError(parsed.error));
    setBusy(true);
    const { error } = editing
      ? await supabase.from("categories").update(parsed.data).eq("id", editing.id)
      : await supabase.from("categories").insert({ ...parsed.data, user_id: userId });
    setBusy(false);
    if (error) return setError(error.code === "23505" ? "You already have a category with that name." : errorMessage(error));
    toast(editing ? "Category updated" : "Category added");
    close();
    await refreshCategories();
    notifyChange();
  }

  async function addSuggestions() {
    const rows = CATEGORY_SUGGESTIONS.filter((s) => picked.includes(s.name)).map((s) => ({ ...s, user_id: userId }));
    if (!rows.length) return;
    setBusy(true);
    const { error } = await supabase.from("categories").insert(rows);
    setBusy(false);
    if (error) return toast(errorMessage(error), "error");
    toast(`${rows.length} ${rows.length === 1 ? "category" : "categories"} added`);
    setPicked([]);
    await refreshCategories();
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    const { error } = await supabase.from("categories").delete().eq("id", deleting.id);
    setBusy(false);
    if (error) return toast(errorMessage(error), "error");
    toast("Category deleted");
    setDeleting(null);
    await refreshCategories();
    notifyChange();
  }

  return (
    <>
      <PageHeader title="Categories" subtitle="Organize transactions your way." actions={<Button onClick={() => openForm()}><Plus className="size-4" /> New category</Button>} />

      {suggestions.length > 0 && (
        <Card className="mb-6">
          <CardHeader title="Suggestions" subtitle="Optional. Tap to select, then add. Nothing is created unless you choose it." />
          <div className="flex flex-wrap gap-2 p-5 pt-3">
            {suggestions.map((s) => {
              const on = picked.includes(s.name);
              return (
                <button
                  key={s.name}
                  onClick={() => setPicked((p) => (on ? p.filter((x) => x !== s.name) : [...p, s.name]))}
                  className={cx("flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition", on ? "border-accent bg-accent/10 text-text" : "border-border text-muted hover:text-text")}
                  aria-pressed={on}
                >
                  {on ? <Check className="size-3.5 text-accent" /> : <span className="size-2 rounded-full" style={{ background: s.color }} />}
                  {s.name}
                </button>
              );
            })}
          </div>
          <div className="flex gap-2 px-5 pb-5">
            <Button size="sm" disabled={!picked.length} loading={busy && picked.length > 0} onClick={addSuggestions}>Add {picked.length || ""} selected</Button>
            {picked.length < suggestions.length && <Button size="sm" variant="ghost" onClick={() => setPicked(suggestions.map((s) => s.name))}>Select all</Button>}
          </div>
        </Card>
      )}

      <Card>
        {categories.length === 0 ? (
          <EmptyState icon={<Tags className="size-6" />} title="No categories yet" body="Create your own or pick from the suggestions above." />
        ) : (
          <ul className="divide-y divide-border">
            {categories.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-5 py-3">
                <span className="size-3 rounded-full" style={{ background: c.color }} />
                <span className="flex-1 text-sm font-medium">{c.name}</span>
                <Badge tone={c.kind === "income" ? "income" : c.kind === "expense" ? "muted" : "accent"}>{c.kind === "both" ? "Income & expense" : c.kind === "income" ? "Income" : "Expense"}</Badge>
                <button onClick={() => openForm(c)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text" aria-label={`Rename ${c.name}`}><Pencil className="size-4" /></button>
                <button onClick={() => setDeleting(c)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-expense" aria-label={`Delete ${c.name}`}><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal
        open={creating || !!editing}
        onClose={close}
        title={editing ? "Edit category" : "New category"}
        footer={<><Button variant="secondary" onClick={close}>Cancel</Button><Button type="submit" form="cat-form" loading={busy}>Save</Button></>}
      >
        <form id="cat-form" onSubmit={save} className="space-y-4" noValidate>
          <Field label="Name"><Input value={name} maxLength={50} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Used for">
            <Segmented value={kind} onChange={setKind} options={[{ value: "expense", label: "Expenses" }, { value: "income", label: "Income" }, { value: "both", label: "Both" }]} />
          </Field>
          <Field label="Color">
            <div className="flex flex-wrap gap-2">
              {COLOR_CHOICES.map((c) => (
                <button type="button" key={c} onClick={() => setColor(c)} aria-label={`Color ${c}`} className={cx("size-8 rounded-full border-2 transition", color === c ? "border-text scale-110" : "border-transparent")} style={{ background: c }} />
              ))}
            </div>
          </Field>
          {error && <Alert>{error}</Alert>}
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
        loading={busy}
        title="Delete category?"
        body={<>Transactions in <b className="text-text">{deleting?.name}</b> will be kept and marked Uncategorized. Any budget for this category will be removed.</>}
      />
    </>
  );
}
