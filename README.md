# My Expense Tracker

A private, installable personal finance app: income and expenses, categories, monthly budgets,
savings goals, recurring schedules (confirmed manually), reports with CSV/Excel export, light/dark mode.

* **Live app:** https://my-expense-tracker-career-pilot20.vercel.app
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

**Never** add the Supabase service-role key or the database password to this app. It does not need them:
account deletion runs through a locked-down database function.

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
   * Site URL: `https://my-expense-tracker-career-pilot20.vercel.app`
   * Redirect URLs: `https://my-expense-tracker-career-pilot20.vercel.app/**`, `http://localhost:3000/**`
   (add any custom domain here too if you attach one in Vercel).
4. Vercel Authentication protects preview deployments only; production is public (the app itself requires login).

## Install on iPhone (Safari)

1. Open https://my-expense-tracker-career-pilot20.vercel.app in **Safari** and log in.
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
* Only the publishable key reaches the browser.

## Testing results (2026-12-17)

| Area | Method | Result |
| --- | --- | --- |
| RLS / two-user isolation, CRUD, constraints, sanitising, recurring confirm/skip/pause, category delete behaviour, account-deletion guard | 40 checks run in Postgres as two real `authenticated` users (`tests/rls.sql` is the reusable version) | 40/40 pass |
| Account deletion | `delete_my_account` run as each test user | user and all rows removed (0 rows left in every table) |
| Budget, savings, report, date-range and export calculations; form validation | `npm test` (9 unit tests) | 9/9 pass |
| Lint, type-check, production build | `npm run lint`, `tsc`, `next build` | pass |
| Production deployment | Fetched live URL | 200 OK; `/dashboard` redirects to `/login` when signed out; manifest, service worker and security headers served |
| Registration + email verification, password reset email, iPhone install, Windows install, multi-device sync | Needs a real inbox and devices | To be confirmed by the owner (see limitations) |

## Known limitations

* **Auth emails** use Supabase's built-in mailer, which is rate-limited (a few emails per hour) on the free plan. For more volume, add a free SMTP provider in Supabase → Auth → SMTP.
* **Verification/reset links opened on a different device or browser** than the one used to request them: sign-up still verifies the email (you're asked to log in); password reset asks you to open the link in the same browser. To make links work across devices, change the Supabase email templates to use `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` (sign-up) and `…&type=recovery&next=/reset-password` (reset); the `/auth/confirm` route already supports this.
* **Currency** changes the display symbol only; amounts are not converted, and all records share one currency.
* **Multi-device sync** happens on page load and whenever the app regains focus (no live push).
* **Offline:** the app shell loads offline, but data needs a connection (nothing financial is cached on the device).
* **Leaked-password protection** (HaveIBeenPwned check) is a Supabase Pro feature and is off.
