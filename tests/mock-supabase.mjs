// Minimal Supabase mock (auth + PostgREST + storage) for UI crash testing. Not a real backend.
import http from "node:http";
const PORT = 54329;
const UID = "11111111-1111-4111-8111-111111111111";
let dataset = process.env.DATASET || "full";
const log = [];

const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const uuid = () => crypto.randomUUID();

function makeFull() {
  const cats = [
    ["c1", "Groceries", "expense", "#f47230"], ["c2", "Rent", "expense", "#00b894"], ["c3", "Credit card bill", "expense", "#257de0"],
    ["c4", "Salary", "income", "#34f5a8"], ["c5", "A very very long category name for testing", "both", "#ee7fac"], ["c6", "Shopping", "expense", "#6a4ce2"],
  ].map(([id, name, kind, color]) => ({ id: `00000000-0000-4000-8000-0000000000${id.slice(1).padStart(2, "0")}`, user_id: UID, name, kind, color, created_at: "2026-01-01", updated_at: "2026-01-01" }));
  const C = (i) => cats[i - 1].id;
  const tx = [];
  for (let m = 0; m < 7; m++) {
    const base = m * 30;
    tx.push({ type: "income", amount: 5000, category_id: C(4), description: "Salary", transaction_date: daysAgo(base + 2) });
    tx.push({ type: "expense", amount: 1500, category_id: C(2), description: "Rent", transaction_date: daysAgo(base + 3) });
    tx.push({ type: "expense", amount: 300 + m * 20, category_id: C(1), description: "Groceries", transaction_date: daysAgo(base + 5) });
    if (m < 5) tx.push({ type: "expense", amount: 649, category_id: null, description: `NETFLIX.COM ${1000 + m}`, transaction_date: daysAgo(base + 8) });
    if (m % 2 === 0) tx.push({ type: "income", amount: 750 + m * 10, category_id: C(5), description: "Freelance logo", transaction_date: daysAgo(base + 9) });
    tx.push({ type: "expense", amount: m === 0 ? 900 : 120, category_id: C(6), description: "Shopping", transaction_date: daysAgo(base + 1) });
  }
  tx.push({ type: "expense", amount: 42.5, category_id: null, description: "Uncategorized thing", transaction_date: daysAgo(0) });
  tx.push({ type: "expense", amount: 9999999.99, category_id: C(5), description: "X".repeat(200), transaction_date: daysAgo(4), notes: "N".repeat(1000), payment_method: "Credit card", receipt_path: `${UID}/t/r.jpg` });
  tx.push({ type: "expense", amount: 15, category_id: "99999999-9999-4999-8999-999999999999", description: "Points at deleted category", transaction_date: daysAgo(6) });
  const transactions = tx.map((t) => ({ id: uuid(), user_id: UID, payment_method: null, notes: null, recurring_id: null, receipt_path: null, created_at: t.transaction_date + "T10:00:00Z", updated_at: t.transaction_date, ...t }));
  return {
    profiles: [{ id: UID, email: "test@example.test", display_name: "Test User With A Long Display Name" }],
    user_settings: [{ user_id: UID, currency: "INR", date_format: "dd/MM/yyyy", theme: "dark", payoff_extra: "200.00", payoff_strategy: "avalanche", monthly_email: false, last_summary_month: null, payday_day: 1, pay_frequency: "monthly", payday_day2: null, pay_weekday: null, pay_anchor: null, monthly_income: null, onboarded_at: "2026-12-01T00:00:00Z", morning_checkin: false, split_needs: 50, split_wants: 30, split_savings: 20 }],
    categories: cats,
    transactions,
    budgets: [
      { id: uuid(), user_id: UID, category_id: null, amount: "3000.00", created_at: "2026-01-01", updated_at: "2026-01-01" },
      { id: uuid(), user_id: UID, category_id: C(1), amount: "250.00", created_at: "2026-01-01", updated_at: "2026-01-01" },
      { id: uuid(), user_id: UID, category_id: C(6), amount: "1000.00", created_at: "2026-01-01", updated_at: "2026-01-01" },
    ],
    savings_goals: [
      { id: uuid(), user_id: UID, name: "Emergency fund", target_amount: "10000.00", current_amount: "2500.00", target_date: daysAgo(-300), description: "Six months", created_at: "2026-01-01", updated_at: "2026-01-01" },
      { id: uuid(), user_id: UID, name: "Done goal", target_amount: "100.00", current_amount: "150.00", target_date: null, description: null, created_at: "2026-01-01", updated_at: "2026-01-01" },
      { id: uuid(), user_id: UID, name: "Overdue goal", target_amount: "5000.00", current_amount: "0.00", target_date: daysAgo(30), description: null, created_at: "2026-01-01", updated_at: "2026-01-01" },
    ],
    recurring_transactions: [
      { id: uuid(), user_id: UID, type: "expense", amount: "1500.00", category_id: C(2), description: "Rent", frequency: "monthly", start_date: daysAgo(200), next_due_date: daysAgo(2), end_date: null, is_active: true, last_recorded_date: null, payment_method: null, notes: null, created_at: "2026-01-01", updated_at: "2026-01-01" },
      { id: uuid(), user_id: UID, type: "expense", amount: "15.99", category_id: null, description: "Streaming", frequency: "weekly", start_date: daysAgo(10), next_due_date: daysAgo(-5), end_date: null, is_active: true, last_recorded_date: null, payment_method: null, notes: null, created_at: "2026-01-01", updated_at: "2026-01-01" },
      { id: uuid(), user_id: UID, type: "income", amount: "5000.00", category_id: C(4), description: "Salary", frequency: "monthly", start_date: daysAgo(200), next_due_date: daysAgo(-10), end_date: null, is_active: false, last_recorded_date: null, payment_method: null, notes: null, created_at: "2026-01-01", updated_at: "2026-01-01" },
    ],
    debts: [
      { id: uuid(), user_id: UID, name: "Card", kind: "credit_card", balance: "3000.00", apr: "36.000", min_payment: "90.00", due_day: 5, notes: null, created_at: "2026-01-01", updated_at: "2026-01-01" },
      { id: uuid(), user_id: UID, name: "Underwater loan", kind: "loan", balance: "100000.00", apr: "40.000", min_payment: "10.00", due_day: null, notes: "grows", created_at: "2026-01-02", updated_at: "2026-01-02" },
      { id: uuid(), user_id: UID, name: "Car EMI with a very long lender name that keeps going", kind: "emi", balance: "250000.00", apr: "9.000", min_payment: "12500.00", due_day: new Date(Date.now() + 86400000).getDate(), remind_days: 2, last_paid_on: null, notes: null, created_at: "2026-01-04", updated_at: "2026-01-04" },
      { id: uuid(), user_id: UID, name: "Zero", kind: "emi", balance: "0.00", apr: "0.000", min_payment: "0.00", due_day: null, notes: null, created_at: "2026-01-03", updated_at: "2026-01-03" },
    ],
  };
}
function makeEmpty() {
  return {
    profiles: [{ id: UID, email: "test@example.test", display_name: null }],
    user_settings: [{ user_id: UID, currency: "USD", date_format: "MM/dd/yyyy", theme: "dark", payoff_extra: "0.00", payoff_strategy: "avalanche", monthly_email: false, last_summary_month: null, payday_day: null, pay_frequency: "monthly", payday_day2: null, pay_weekday: null, pay_anchor: null, monthly_income: null, onboarded_at: null, morning_checkin: false, split_needs: 50, split_wants: 30, split_savings: 20 }],
    categories: [], transactions: [], budgets: [], savings_goals: [], recurring_transactions: [], debts: [],
  };
}
let db = dataset === "empty" ? makeEmpty() : makeFull();

const user = { id: UID, aud: "authenticated", role: "authenticated", email: "test@example.test", app_metadata: { provider: "email" }, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*", ...headers });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  let raw = ""; for await (const c of req) raw += c;
  const body = raw ? JSON.parse(raw) : null;
  log.push(`${req.method} ${url.pathname}${url.search}`);
  if (req.method === "OPTIONS") return send(res, 204);
  if (url.pathname === "/__dataset") { dataset = url.searchParams.get("d"); db = dataset === "empty" ? makeEmpty() : makeFull(); return send(res, 200, { dataset }); }
  if (url.pathname === "/__log") return send(res, 200, log.splice(0));
  if (url.pathname === "/auth/v1/user") return send(res, 200, user);
  if (url.pathname.startsWith("/auth/v1/.well-known")) return send(res, 200, { keys: [] });
  if (url.pathname.startsWith("/auth/v1/")) return send(res, 200, {});
  if (url.pathname.startsWith("/storage/v1/object/list")) return send(res, 200, []);
  if (url.pathname.startsWith("/storage/v1/object/sign")) return send(res, 200, { signedURL: "/storage/v1/object/sign/x?token=y" });
  if (url.pathname.startsWith("/storage/v1/")) return send(res, 200, { Key: "receipts/x" });
  // Fund price source (set FUND_API_URL=http://localhost:54329). Made-up prices, for tests only.
  if (url.pathname === "/mf/search") return send(res, 200, [{ schemeCode: 500001, schemeName: "Test Midcap Fund - Direct Plan - Growth" }, { schemeCode: 500002, schemeName: "Test Fund - Regular Plan - Growth" }, { schemeCode: 500003, schemeName: "Test Closed Fund - Direct Plan - Growth" }]);
  const fund = url.pathname.match(/^\/mf\/(\d+)$/);
  if (fund) {
    if (dataset === "noprices") return send(res, 500, {});
    const code = Number(fund[1]);
    const names = { 120716: ["Test Nifty 50 Index Fund - Direct Plan - Growth", "Other Scheme - Index Funds"], 119125: ["Test Liquid Fund - Direct Plan - Growth", "Debt Scheme - Liquid Fund"], 119132: ["Test Gold ETF Fund of Fund - Direct Plan - Growth", "Other Scheme - FoF Domestic"] };
    const [scheme_name, scheme_category] = names[code] ?? [`Test Fund ${code} - Direct Plan - Growth`, "Equity Scheme - Mid Cap Fund"];
    const swing = code === 119125 ? 0 : 15;
    const start = code === 500003 ? 400 : 1;
    const data = Array.from({ length: 1500 }, (_, i) => { const [y, m, d] = daysAgo(start + i).split("-"); return { date: `${d}-${m}-${y}`, nav: (100 - i * 0.02 + swing * Math.sin(i / 90)).toFixed(5) }; });
    return send(res, 200, { meta: { scheme_code: code, scheme_name, scheme_category }, data, status: "SUCCESS" });
  }
  if (url.pathname.startsWith("/rest/v1/rpc/")) return send(res, 200, null);
  const m = url.pathname.match(/^\/rest\/v1\/(\w+)$/);
  if (!m) return send(res, 404, { message: "not found" });
  const t = m[1];
  db[t] ||= [];
  const filters = [...url.searchParams.entries()].filter(([k, v]) => !["select", "order", "limit", "offset", "on_conflict", "columns"].includes(k) && /^eq\./.test(v));
  const match = (r) => filters.every(([k, v]) => String(r[k]) === v.slice(3));
  const single = (req.headers.accept || "").includes("vnd.pgrst.object");
  if (req.method === "GET" || req.method === "HEAD") {
    let rows = db[t].filter(match);
    const order = url.searchParams.get("order");
    if (order) { const [col, dir] = order.split(",")[0].split("."); rows = [...rows].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (dir === "desc" ? -1 : 1)); }
    const range = req.headers.range; if (range) { const [a, b] = range.split("-").map(Number); rows = rows.slice(a, b + 1); }
    const lim = url.searchParams.get("limit"); if (lim) rows = rows.slice(0, Number(lim));
    if (single) return rows.length ? send(res, 200, rows[0]) : send(res, 406, { code: "PGRST116", message: "no rows" });
    return send(res, 200, rows, { "content-range": `0-${Math.max(0, rows.length - 1)}/${rows.length}` });
  }
  if (req.method === "POST") {
    const items = (Array.isArray(body) ? body : [body]).map((r) => ({ id: uuid(), user_id: UID, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...(t === "calendar_feeds" ? { token: "a".repeat(64) } : {}), ...r }));
    db[t].push(...items);
    return send(res, 201, single ? items[0] : items);
  }
  if (req.method === "PATCH") {
    const rows = db[t].filter(match); rows.forEach((r) => Object.assign(r, body));
    return send(res, 200, single ? rows[0] ?? null : rows);
  }
  if (req.method === "DELETE") { db[t] = db[t].filter((r) => !match(r)); return send(res, 204); }
  send(res, 405, {});
}).listen(PORT, () => console.log("mock on", PORT));
