// Integration + RLS isolation test against a real Supabase project.
// Usage: SUPABASE_URL=... SUPABASE_KEY=<publishable key> \
//        USER_A=a@x.com USER_B=b@x.com PASSWORD=... node tests/integration.mjs
// Uses only the public key; every check goes through RLS exactly like the app.
import { createClient } from "@supabase/supabase-js";

const { SUPABASE_URL, SUPABASE_KEY, USER_A, USER_B, PASSWORD } = process.env;
let pass = 0, fail = 0;
const ok = (cond, name, extra = "") => {
  if (cond) { pass++; console.log("  PASS", name); } else { fail++; console.log("  FAIL", name, extra); }
};
const client = () => createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });

async function login(email) {
  const c = client();
  const { data, error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return { c, id: data.user.id };
}

console.log("Auth");
const bad = await client().auth.signInWithPassword({ email: USER_A, password: "wrong-password-1" });
ok(!!bad.error, "wrong password rejected");
const A = await login(USER_A);
const B = await login(USER_B);
ok(!!A.id && !!B.id && A.id !== B.id, "two users logged in");

console.log("Anonymous access");
const anon = client();
for (const t of ["transactions", "categories", "budgets", "savings_goals", "recurring_transactions", "profiles", "user_settings"]) {
  const { data, error } = await anon.from(t).select("*");
  ok(error || (data ?? []).length === 0, `anon cannot read ${t}`);
}
const anonIns = await anon.from("transactions").insert({ user_id: A.id, type: "expense", amount: 1, description: "x", transaction_date: "2026-01-01" });
ok(!!anonIns.error, "anon cannot insert transactions");

console.log("Profile & settings bootstrap");
const prof = await A.c.from("profiles").select("*");
ok(prof.data?.length === 1 && prof.data[0].id === A.id, "user sees only own profile");
const set = await A.c.from("user_settings").select("*").single();
ok(set.data?.currency === "USD", "default currency USD");
const startTx = await A.c.from("transactions").select("id");
ok((startTx.data ?? []).length === 0, "new account has no transactions (no sample data)");
const startCats = await A.c.from("categories").select("id");
ok((startCats.data ?? []).length === 0, "new account has no preloaded categories");

console.log("Categories");
const catA = await A.c.from("categories").insert({ user_id: A.id, name: "  Groceries  ", kind: "expense", color: "#00b894" }).select().single();
ok(!catA.error && catA.data.name === "Groceries", "create category (trimmed)", catA.error?.message);
const dup = await A.c.from("categories").insert({ user_id: A.id, name: "groceries", kind: "expense", color: "#00b894" });
ok(dup.error?.code === "23505", "duplicate name (case-insensitive) rejected");
const salaryCat = await A.c.from("categories").insert({ user_id: A.id, name: "Salary", kind: "income", color: "#257de0" }).select().single();
const ren = await A.c.from("categories").update({ name: "Food & Groceries" }).eq("id", catA.data.id).select().single();
ok(ren.data?.name === "Food & Groceries", "rename category");
const catB = await B.c.from("categories").insert({ user_id: B.id, name: "B-only", kind: "expense", color: "#f47230" }).select().single();

console.log("Transactions");
const e1 = await A.c.from("transactions").insert({ user_id: A.id, type: "expense", amount: 120.5, category_id: catA.data.id, description: "Weekly shop", transaction_date: "2026-12-05", payment_method: "Debit card" }).select().single();
ok(!e1.error, "add expense", e1.error?.message);
const i1 = await A.c.from("transactions").insert({ user_id: A.id, type: "income", amount: 3000, category_id: salaryCat.data.id, description: "Paycheck", transaction_date: "2026-12-01" }).select().single();
ok(!i1.error, "add income", i1.error?.message);
const neg = await A.c.from("transactions").insert({ user_id: A.id, type: "expense", amount: -5, description: "neg", transaction_date: "2026-12-01" });
ok(!!neg.error, "negative amount rejected by DB");
const cents3 = await A.c.from("transactions").insert({ user_id: A.id, type: "expense", amount: 1.005, description: "round", transaction_date: "2026-12-01" }).select().single();
ok(!cents3.error && Number(cents3.data.amount) === 1.01 || Number(cents3.data?.amount) === 1, "amount stored with 2 decimals", String(cents3.data?.amount));
await A.c.from("transactions").delete().eq("id", cents3.data?.id);
const blank = await A.c.from("transactions").insert({ user_id: A.id, type: "expense", amount: 5, description: "   ", transaction_date: "2026-12-01" });
ok(!!blank.error, "blank description rejected (server-side sanitising)");
const ctrl = await A.c.from("transactions").insert({ user_id: A.id, type: "expense", amount: 5, description: "Coffee\u0007\u0000x", transaction_date: "2026-12-02" }).select().single();
ok(!ctrl.error && ctrl.data.description === "Coffeex", "control characters stripped", ctrl.error?.message ?? ctrl.data?.description);
const badType = await A.c.from("transactions").insert({ user_id: A.id, type: "transfer", amount: 5, description: "x", transaction_date: "2026-12-01" });
ok(!!badType.error, "invalid type rejected");
const upd = await A.c.from("transactions").update({ amount: 130.25, notes: "edited" }).eq("id", e1.data.id).select().single();
ok(upd.data?.amount == 130.25 && upd.data.updated_at > upd.data.created_at, "edit transaction updates updated_at");
const del = await A.c.from("transactions").delete().eq("id", ctrl.data.id).select();
ok(del.data?.length === 1, "delete transaction");
const search = await A.c.from("transactions").select("*").ilike("description", "%shop%");
ok(search.data?.length === 1, "search by description");
const byCat = await A.c.from("transactions").select("*").eq("category_id", catA.data.id);
ok(byCat.data?.length === 1, "filter by category");
const byDate = await A.c.from("transactions").select("*").gte("transaction_date", "2026-12-01").lte("transaction_date", "2026-12-31");
ok(byDate.data?.length === 2, "filter by date");

console.log("RLS isolation (user B vs user A data)");
const bRead = await B.c.from("transactions").select("*");
ok((bRead.data ?? []).every((t) => t.user_id === B.id) && !(bRead.data ?? []).some((t) => t.id === e1.data.id), "B cannot read A's transactions");
const bCats = await B.c.from("categories").select("*");
ok(!(bCats.data ?? []).some((c) => c.user_id === A.id), "B cannot read A's categories");
const bUpd = await B.c.from("transactions").update({ amount: 1 }).eq("id", e1.data.id).select();
ok((bUpd.data ?? []).length === 0, "B cannot update A's transaction");
const bDel = await B.c.from("transactions").delete().eq("id", e1.data.id).select();
ok((bDel.data ?? []).length === 0, "B cannot delete A's transaction");
const still = await A.c.from("transactions").select("amount").eq("id", e1.data.id).single();
ok(Number(still.data?.amount) === 130.25, "A's transaction unchanged after B's attempts");
const bSpoof = await B.c.from("transactions").insert({ user_id: A.id, type: "expense", amount: 9, description: "spoof", transaction_date: "2026-12-01" });
ok(!!bSpoof.error, "B cannot insert rows as A");
const bForeignCat = await B.c.from("transactions").insert({ user_id: B.id, type: "expense", amount: 9, description: "x", category_id: catA.data.id, transaction_date: "2026-12-01" });
ok(!!bForeignCat.error, "B cannot attach A's category to own transaction");
const aForeignCat = await A.c.from("budgets").insert({ user_id: A.id, category_id: catB.data.id, amount: 10 });
ok(!!aForeignCat.error, "A cannot budget against B's category");
const bProf = await B.c.from("profiles").update({ display_name: "hacked" }).eq("id", A.id).select();
ok((bProf.data ?? []).length === 0, "B cannot edit A's profile");
const bSettings = await B.c.from("user_settings").update({ currency: "EUR" }).eq("user_id", A.id).select();
ok((bSettings.data ?? []).length === 0, "B cannot change A's settings");

console.log("Budgets");
const ob = await A.c.from("budgets").insert({ user_id: A.id, category_id: null, amount: 2000 }).select().single();
ok(!ob.error, "overall monthly budget", ob.error?.message);
const ob2 = await A.c.from("budgets").insert({ user_id: A.id, category_id: null, amount: 100 });
ok(ob2.error?.code === "23505", "only one overall budget");
const cb = await A.c.from("budgets").insert({ user_id: A.id, category_id: catA.data.id, amount: 100 }).select().single();
ok(!cb.error, "category budget");
const eb = await A.c.from("budgets").update({ amount: 125 }).eq("id", cb.data.id).select().single();
ok(Number(eb.data?.amount) === 125, "edit budget");
const bBud = await B.c.from("budgets").select("*");
ok(!(bBud.data ?? []).some((b) => b.user_id === A.id), "B cannot read A's budgets");

console.log("Savings goals");
const g = await A.c.from("savings_goals").insert({ user_id: A.id, name: "Emergency fund", target_amount: 1000, current_amount: 250, target_date: "2027-06-30" }).select().single();
ok(!g.error, "create goal", g.error?.message);
const gneg = await A.c.from("savings_goals").insert({ user_id: A.id, name: "x", target_amount: 0 });
ok(!!gneg.error, "zero target rejected");
const gu = await A.c.from("savings_goals").update({ current_amount: 400 }).eq("id", g.data.id).select().single();
ok(Number(gu.data?.current_amount) === 400, "update saved amount");
const bG = await B.c.from("savings_goals").delete().eq("id", g.data.id).select();
ok((bG.data ?? []).length === 0, "B cannot delete A's goal");

console.log("Recurring (manual confirmation only)");
const r = await A.c.from("recurring_transactions").insert({ user_id: A.id, type: "expense", amount: 15.99, description: "Streaming", frequency: "monthly", start_date: "2026-11-30", next_due_date: "2026-11-30" }).select().single();
ok(!r.error, "create schedule", r.error?.message);
const before = await A.c.from("transactions").select("id").eq("recurring_id", r.data.id);
ok((before.data ?? []).length === 0, "creating a schedule records nothing");
const bRec = await B.c.rpc("record_recurring_occurrence", { p_recurring_id: r.data.id });
ok(!!bRec.error, "B cannot record A's schedule");
const rec = await A.c.rpc("record_recurring_occurrence", { p_recurring_id: r.data.id });
ok(!rec.error, "confirm occurrence", rec.error?.message);
const after = await A.c.from("recurring_transactions").select("*").eq("id", r.data.id).single();
ok(after.data.next_due_date === "2026-12-30", "next due advanced one month", after.data.next_due_date);
const skip = await A.c.rpc("skip_recurring_occurrence", { p_recurring_id: r.data.id });
ok(skip.data === "2027-01-30", "skip advances without recording", String(skip.data));
const pause = await A.c.from("recurring_transactions").update({ is_active: false }).eq("id", r.data.id);
const recPaused = await A.c.rpc("record_recurring_occurrence", { p_recurring_id: r.data.id });
ok(!pause.error && !!recPaused.error, "paused schedule cannot be recorded");
const wk = await A.c.from("recurring_transactions").insert({ user_id: A.id, type: "income", amount: 50, description: "Biweekly", frequency: "biweekly", start_date: "2026-12-01", next_due_date: "2026-12-01", end_date: "2026-12-10" }).select().single();
await A.c.rpc("record_recurring_occurrence", { p_recurring_id: wk.data.id });
const wk2 = await A.c.from("recurring_transactions").select("*").eq("id", wk.data.id).single();
ok(wk2.data.next_due_date === "2026-12-15" && wk2.data.is_active === false, "schedule auto-ends after end date");

console.log("Account deletion guard");
const wrong = await A.c.rpc("delete_my_account", { confirm_email: "not-me@example.com" });
ok(!!wrong.error, "deletion requires matching email");
const anonDel = await anon.rpc("delete_my_account", { confirm_email: USER_A });
ok(!!anonDel.error, "anon cannot call delete_my_account");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
