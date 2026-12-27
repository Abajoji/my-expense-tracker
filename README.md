# My Expense Tracker

A private, installable personal finance app: income and expenses, categories, monthly budgets,
savings goals, recurring schedules (confirmed manually), reports with CSV/Excel export, light/dark mode.

* **Live app:** https://my-expenses-hub.vercel.app
* **Stack:** Next.js 16 (App Router, TypeScript), Tailwind CSS 4, Recharts, Supabase (Postgres, Auth, RLS), Vercel
* **No sample data, no ads, no bank connections, no paid APIs.** Everything is entered by the user.

## Features

| Area | What you can do |
| --- | --- |
| Dashboard | Income, expenses, savings, available balance, monthly budget, savings-goal progress; income vs expenses, spending by category, 12-month trend, annual trend; filters: today, this week, this month, last month, this year, custom range |
| Transactions | Add/edit/delete income and expenses; amount, category, description, date, payment method, notes; search; filter by type, category and date; CSV/Excel export of the filtered list |
| Categories | Create, rename, delete; optional suggestions (Food, Groceries, Rent, …) that are only added if you pick them |
| Budgets | Overall monthly budget and per-category budgets; spent, remaining, progress; in-app over-budget alerts; browse past months |
| Savings goals | Multiple goals with target, saved amount, target date, description; progress %, remaining, monthly target, completion status; add/withdraw |
| Recurring | Weekly, every 2 weeks, monthly, quarterly, annually; pause/resume, edit, delete. **Nothing is ever posted automatically**: due items appear for review and are recorded only when you press Confirm (or Skip) |
| Reports | Monthly, quarterly, annual: total income, expenses, net savings, category breakdown, month-by-month comparison (and vs previous period / same month last year), highest-spending categories, average monthly spending; CSV and multi-sheet Excel export |
| Insights | One page with three tabs and a month picker. **Monthly summary**: income, spending, saved and average per day vs last month, what changed by category, biggest expenses. **Categories**: 6-month stacked chart, per-category trend, average, share and month-over-month change. **Budget vs actual**: bar per category with the budget marked, plus spending that has no budget |
| Quick entry | Amount field focused on open, last-used category remembered per type, past descriptions suggested (picking one fills its category), Today/Yesterday buttons, “Save & add another”, press **N** to add from anywhere on desktop |
| Goal forecast | For each goal: months to reach it at your current savings pace (last 3 complete months), the estimated date, and **why it changed** since the previous 3-month window, broken down by the categories (and income) that moved |
| Ask assistant | Floating "Ask" chat. Built-in (free, no key): spending questions, budgets, bills, and money-target plans for any amount ("I want to build 100k in 3 years") with follow-up questions. Optional AI brain (`GEMINI_API_KEY`, Google Gemini free tier): a tool-using agent that calculates over your own records (spending lookups, transaction search, target plans, what-if cuts, debt payoff, budget suggestions). It can only *propose* a goal or budget; nothing is saved until you tap the button |
| Log by chat or voice | In Ask, type or tap the mic: "spent 450 on Swiggy and 200 petrol", "chai 20 aur auto 80 yesterday by upi", "got salary 50k". It splits the phrase into entries, picks categories (your past choices for that merchant first, then keywords, else a suggested new category) and shows editable cards; nothing is saved until you tap Save. Works without AI; with `GEMINI_API_KEY` the AI also handles messy phrasing |
| Money plan | "Safe to spend today" (income − spent − bills and EMIs still due − savings share, ÷ days left), payday split (needs / wants / savings, editable %), subscription finder (repeating charges not yet set up as bills, one tap to track), side-income tracker |
| Home (v2) | Big quick-add box (type, speak, or snap a receipt; drafts are saved only on tap), today's spending, next bill. Safe to spend counts to your next payday (Settings: monthly, twice a month, every 2 weeks or weekly), with On track / Tight / Overspent and "cut about X a day until payday" |
| First-run setup | Three optional questions for new users: payday and usual pay, biggest monthly bill (creates a monthly bill), one goal. Skippable |
| Receipt scan | On-device OCR with tesseract.js (photo never leaves the phone for scanning; language data loads from a public CDN). Finds merchant, total and date; you confirm before saving, and the photo is attached as the receipt |
| Morning check-in | Opt-in push around 8 AM IST: safe to spend today and the next bill, from the same daily cron as due alerts (`checkin_jobs()`) |
| Your data | Excel/CSV export, "Delete my data" (type DELETE; keeps the login), public `/privacy` page |
| Grow money | Educational, not advice: emergency fund (6 months of spending), costly debt (12%+) first, a SIP / safe / gold mix by risk comfort and time horizon with projections at assumed returns, prepay-EMI-vs-invest comparison, trading caution, India tax-saver reminder before 31 March (INR users) |
| Practice investing | `/invest`: **pretend money only**, no broker and no real orders. Two questions give a suggested mix (shares / steady / gold) with the reason, the risk and the real biggest past fall of each example fund. Put in and withdraw at the last published daily price; see gain or loss, plain-language tips and a beginner glossary. A "When to invest or withdraw" tab gives reasons from the user's own numbers (safety money, costly debt, money left, years, mix) and what the example funds' prices did over up to 10 years; it never predicts a price. Any Indian mutual fund can be searched. Prices older than 7 days are marked and can't be used, and a missing price is never guessed. Prices: mfapi.in (free, no key), rupees only |
| Alerts | Dashboard flags unusual spending (a category this month is ≥1.5× its average of the previous 3 months, e.g. "Shopping is 2× your usual") and lists bills due in the next 14 days from your recurring schedules |
| Payoff planner | Enter credit cards, EMIs and loans (balance, yearly rate, minimum payment). Choose highest-rate-first or smallest-balance-first plus an extra monthly amount; see debt-free date, total interest, savings vs minimums only, payoff order and a balance chart |
| Receipts | Attach a receipt photo or PDF (≤5 MB, large photos shrunk in the browser) to any transaction. Stored in a private Supabase Storage bucket under your own folder; viewed through 5-minute signed links; removed when the transaction or account is deleted |
| Monthly email | Opt-in in Settings. On the 1st of each month a Vercel Cron job emails last month's summary; "Send last month's summary now" sends one immediately. Needs the email variables below |
| Settings | Display name, currency (display only, default USD), date format, light/dark/system theme, change password, export all data, delete account (type your email to confirm) |
| Auth | Email sign-up with verification, log in/out, forgot/reset password, persistent sessions, protected routes |
| PWA | Manifest, icons, Apple touch icon, service worker (static assets + offline page only, never financial data), standalone mode |

## Project layout

```
src/app/(auth)/…        login, signup, forgot-password, reset-password
src/app/(app)/…         dashboard, transactions, categories, budgets, goals, recurring, reports, settings
src/app/auth/…          callback (PKCE code), confirm (token_hash), signout
src/proxy.ts            session refresh + route protection (Next 16 "proxy", formerly middleware)
src/lib/…               Supabase clients, calculations, validation (zod), export (CSV/xlsx)
supabase/migrations/    SQL migrations (schema, RLS, functions, indexes)
tests/                  unit tests (calc.test.ts), RLS SQL test (rls.sql), API integration test (integration.mjs)
docs/DATABASE.md        schema and security documentation
```

## Environment variables

| Name | Where | Value |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel (all envs), `.env.local` | `https://ywtbcvcwisrlvjzknvwe.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Vercel (all envs), `.env.local` | Supabase **publishable** key (`sb_publishable_…`). Safe in the browser: all access is enforced by RLS |
| `NEXT_PUBLIC_SITE_URL` | optional | Fallback base URL for auth emails (the app normally uses the browser's origin) |

Optional, for the monthly summary email only. Add these in Vercel → Settings → Environment Variables, **Production only, marked Sensitive**. They are read only by server routes and never reach the browser:

| Name | Value |
| --- | --- |
| `RESEND_API_KEY` | A Resend API key with "Sending access" only (free tier: 3,000 emails/month) |
| `EMAIL_FROM` | Sender, e.g. `My Expenses <summary@your-domain.com>`. Without a verified domain use `My Expenses <onboarding@resend.dev>`, which can only deliver to the email address that owns the Resend account |
| `CRON_SECRET` | A long random string. Vercel sends it to `/api/cron/monthly-summary`; other callers get 401 |
| `SUPABASE_SECRET_KEY` | Supabase secret key (`sb_secret_…`), used only by the cron route to read opted-in users' data. Every query is filtered by user id. The "send now" button doesn't need it (it uses your own session) |

Optional, for the AI assistant only (Production, Sensitive). Without it the assistant uses its built-in answers:

| Name | Value |
| --- | --- |
| `GEMINI_API_KEY` | Free key from https://aistudio.google.com/apikey (no card needed) |
| `GEMINI_MODEL` | Optional model override; default tries `gemini-flash-latest`, then other free Flash models |

Privacy: with the AI on, each question sends a summary of that user's own finances (monthly totals, categories, goals, debts, bills, recent large expenses) and the tools' results to Google. On Google's free tier that content may be used to improve Google's products and reviewed by people. Leave the key unset to keep everything inside Supabase + Vercel. If the free limit is reached, the assistant falls back to its built-in answers.

Due-date alerts (EMIs, cards, loans and recurring bills). Already set in Vercel:

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Web Push public key (safe in the browser) |
| `VAPID_PRIVATE_KEY` | Web Push private key (Production, Sensitive) |
| `DUE_ALERTS_TOKEN` | Random token for the `due_push_jobs()` database function; its SHA-256 is stored in `public.cron_tokens`. To rotate it, set a new value here and update the hash |
| `CRON_SECRET` | Vercel Cron sends it to `/api/cron/*`; other callers get 401 |

How alerts reach the user:
* **Phone / desktop notifications**: a Vercel Cron (`/api/cron/due-alerts`, daily 02:30 UTC = 8:00 IST) sends one Web Push per device on the due day and on the "remind me" day, plus the opt-in morning check-in (safe to spend today and the next bill). iPhone needs the app added to the Home Screen first (iOS 16.4+).
* **Calendar subscription**: `/api/calendar/feed/<token>.ics`, a private link per user (Payoff page → "Sync due dates to your calendar") with reminders 48 h and 24 h before each due date. Works with Apple Calendar, Google Calendar (Android; set notifications on the calendar, since Google ignores reminders in subscribed calendars) and Outlook (Windows).
* **In-app banner** on every page when a payment is near, today or overdue, with "Mark paid".

Never put any of these in a `NEXT_PUBLIC_` variable or in browser code, and never add the database password.
Account deletion runs through a locked-down database function and needs no secret key.

Copy `.env.example` to `.env.local` for local development.

## Local development

```bash
npm install
cp .env.example .env.local   # fill in the values above
npm run dev                  # http://localhost:3000
npm test                     # unit tests
npm run lint && npm run typecheck && npm run build
```

## Database

See [docs/DATABASE.md](docs/DATABASE.md). To set up a new Supabase project, run the files in
`supabase/migrations/` in order (SQL editor or `supabase db push`).

## Deployment (Vercel)

1. Vercel project `my-expense-tracker` (team CareerPilot) is linked to this GitHub repo; every push to `main` deploys to production.
2. Environment variables above are set for Production, Preview and Development.
3. Supabase → Authentication → URL Configuration:
   * Site URL: `https://my-expenses-hub.vercel.app`
   * Redirect URLs: `https://my-expenses-hub.vercel.app/**`, `http://localhost:3000/**`
   (add any custom domain here too if you attach one in Vercel).
4. Vercel Authentication protects preview deployments only; production is public (the app itself requires login).

## Install on iPhone (Safari)

1. Open https://my-expenses-hub.vercel.app in **Safari** and log in.
2. Tap the **Share** button (square with an up arrow).
3. Scroll and tap **Add to Home Screen**, then **Add**.
4. Launch **My Expenses** from the home screen. It opens full-screen like a native app and stays signed in.

## Install on Windows (Chrome or Edge)

* **Chrome:** open the site, click the install icon at the right of the address bar (monitor with a down arrow), then **Install**. Or ⋮ menu → *Cast, save and share* → *Install page as app*.
* **Edge:** open the site, click the **App available** icon in the address bar, then **Install**. Or … menu → *Apps* → *Install this site as an app*.
* The app gets a Start menu entry and its own window. Uninstall from the app's own ⋮ menu or Windows Settings → Apps.

## Security

* Row Level Security on every table; users can only read and write their own rows (tested with two accounts).
* Composite foreign keys stop a user from linking their rows to someone else's category or schedule.
* Server-side validation: database CHECK constraints plus sanitising triggers (trim, strip control characters).
* Client-side validation with zod before every write.
* CSV/Excel exports neutralise spreadsheet formula injection.
* Security headers (HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy).
* Only the publishable key reaches the browser. Email and cron secrets are server-only environment variables.
* Receipts: private bucket, storage policies limit each user to `<their user id>/…`, a CHECK constraint stops a transaction pointing at another user's folder, and files are shown only via short-lived signed URLs.

## Testing results (2026-12-17)

| Area | Method | Result |
| --- | --- | --- |
| RLS / two-user isolation, CRUD, constraints, sanitising, recurring confirm/skip/pause, category delete behaviour, account-deletion guard | 40 checks run in Postgres as two real `authenticated` users (`tests/rls.sql` is the reusable version) | 40/40 pass |
| Account deletion | `delete_my_account` run as each test user | user and all rows removed (0 rows left in every table) |
| Budget, savings, report, date-range and export calculations; form validation | `npm test` (9 unit tests) | 9/9 pass |
| Debts table RLS, payoff settings, receipt path constraint, storage folder policies, private bucket | 13 checks run in Postgres as two `authenticated` users, rolled back | 13/13 pass |
| Forecast, payoff (avalanche vs snowball vs minimums, underwater debts), monthly summary | `npm test` | 15/15 pass (all unit tests) |
| Lint, type-check, production build | `npm run lint`, `tsc`, `next build` | pass |
| Production deployment | Fetched live URL | 200 OK; `/dashboard` redirects to `/login` when signed out; manifest, service worker and security headers served |
| Registration + email verification, password reset email, iPhone install, Windows install, multi-device sync | Needs a real inbox and devices | To be confirmed by the owner (see limitations) |

### UI crash sweep

`tests/mock-supabase.mjs` is a tiny fake Supabase (auth, tables, storage) with an empty and a full test dataset, including edge cases such as huge amounts, 200-character descriptions, deleted categories and an unpayable debt. To run the sweep:

```
node tests/mock-supabase.mjs &
export FUND_API_URL=http://localhost:54329
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54329 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=x npx next build && NEXT_PUBLIC_SUPABASE_URL=http://localhost:54329 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=x npx next start -p 3200 &
node tests/ui-sweep.cjs
```

It visits every page and opens the main dialogs and the assistant on phone and desktop sizes. It reports crashes, error screens, NaN/undefined text and horizontal overflow. Result on 2026-12-17: no problems found.

## Known limitations

* **Auth emails** use Supabase's built-in mailer, which is rate-limited (a few emails per hour) on the free plan. For more volume, add a free SMTP provider in Supabase → Auth → SMTP.
* **Verification/reset links opened on a different device or browser** than the one used to request them: sign-up still verifies the email (you're asked to log in); password reset asks you to open the link in the same browser. To make links work across devices, change the Supabase email templates to use `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` (sign-up) and `…&type=recovery&next=/reset-password` (reset); the `/auth/confirm` route already supports this.
* **Currency** changes the display symbol only; amounts are not converted, and all records share one currency.
* **Multi-device sync** happens on page load and whenever the app regains focus (no live push).
* **Offline:** the app shell loads offline, but data needs a connection (nothing financial is cached on the device).
* **Monthly email** stays off until the email variables are set; with Resend's test sender it can only reach the Resend account owner's address. Vercel Hobby cron runs at most once a day and may fire any time within the scheduled hour.
* **Payoff estimates** assume monthly interest at APR ÷ 12 and no new charges; lender statements are the source of truth.
* **HEIC receipt photos** are stored as-is (most browsers other than Safari can't preview them).
* **Leaked-password protection** (HaveIBeenPwned check) is a Supabase Pro feature and is off.
