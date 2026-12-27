# Database schema (Supabase / PostgreSQL)

Project: `my-expense-tracker` (ref `ywtbcvcwisrlvjzknvwe`). Migrations live in
[`supabase/migrations/`](../supabase/migrations) and were applied in this order:

| File | Purpose |
| --- | --- |
| `20261217000100_core_schema.sql` | Tables, constraints, indexes |
| `20261217000200_triggers_rls.sql` | `updated_at` triggers, input sanitising, new-user bootstrap, RLS policies, grants |
| `20261217000300_functions.sql` | RPCs: record/skip recurring occurrence, delete account |
| `20261217000400_fk_indexes.sql` | Indexes covering the composite foreign keys |

All statements are idempotent (`if not exists`, `create or replace`, `drop ... if exists`) so they are safe to re-apply.
No migration inserts any financial data.

## Existing schema conflicts

The only other Supabase project on the account (`careerpilot-ai`) already has a `public.profiles`
table with a different shape and live data. To avoid any conflict, this app uses its **own dedicated
Supabase project**; `careerpilot-ai` was not modified.

## Tables

All user-owned tables have `user_id uuid not null references auth.users(id) on delete cascade`,
`created_at` / `updated_at timestamptz` (auto-maintained), and RLS enabled.
Money columns are `numeric(12,2)` with `> 0` checks (goal `current_amount` allows 0).

| Table | Key columns | Notes |
| --- | --- | --- |
| `profiles` | `id` (= auth user id), `email`, `display_name` | Created by trigger on signup. Users can read/update only their own row. |
| `user_settings` | `user_id` PK, `currency` (ISO 4217, default `USD`), `date_format`, `theme` (default `dark`), `payoff_extra`, `payoff_strategy` (`avalanche`/`snowball`), `monthly_email` (default false), `last_summary_month` (`YYYY-MM`) | Created by trigger on signup. |
| `categories` | `id`, `user_id`, `name` (unique per user, case-insensitive), `kind` (`expense`/`income`/`both`), `color` | No categories are pre-created. Suggestions are offered in the UI only. |
| `transactions` | `id`, `user_id`, `type` (`income`/`expense`), `amount`, `category_id`, `description`, `transaction_date`, `payment_method`, `notes`, `recurring_id`, `receipt_path` | `receipt_path` must start with the owner's user id (CHECK). Composite FK `(category_id, user_id)` guarantees a transaction can only use the owner's own category. Deleting a category sets `category_id` to null (transaction kept). |
| `budgets` | `id`, `user_id`, `category_id` (null = overall monthly budget), `amount` | Unique per `(user_id, category_id)` with `NULLS NOT DISTINCT`, so one overall budget per user. Deleting a category deletes its budget. |
| `savings_goals` | `id`, `user_id`, `name`, `target_amount`, `current_amount`, `target_date`, `description` | Progress, remaining, monthly target and completion are computed in the app. |
| `recurring_transactions` | `id`, `user_id`, `type`, `amount`, `category_id`, `description`, `frequency` (`weekly`/`biweekly`/`monthly`/`quarterly`/`annually`), `start_date`, `next_due_date`, `end_date`, `is_active`, `last_recorded_date` | Schedules only. Nothing is ever posted automatically. |
| `debts` | `id`, `user_id`, `name`, `kind` (`credit_card`/`emi`/`loan`/`other`), `balance` (≥0), `apr` (0–100), `min_payment`, `due_day` (1–31), `notes` | Payoff planner input. User-entered only. Own-row RLS, sanitising trigger. |
| `practice_trades` | `id`, `user_id`, `kind` (`invest`/`withdraw`), `scheme_code`, `scheme_name`, `amount`, `units`, `nav`, `nav_date` | Practice investing (pretend money, rupees). Own-row RLS with select/insert/delete only, so past trades can't be edited. A trigger refuses withdrawing more units than are held. |

### Storage

Bucket `receipts` is **private** (5 MB limit; JPEG, PNG, WebP, HEIC/HEIF, PDF). Policies on `storage.objects` allow
select/insert/update/delete only when the first folder of the object name equals `auth.uid()`.
Files are named `<user id>/<transaction id>/<random>.<ext>`. The app removes a receipt when its transaction is deleted
and removes all of a user's receipts before calling `delete_my_account`.

### Indexes
`transactions(user_id, transaction_date desc)`, `transactions(user_id, type, transaction_date)`,
`(category_id, user_id)` on transactions, budgets and recurring_transactions, `transactions(recurring_id, user_id)`, `recurring_transactions(user_id, is_active, next_due_date)`,
`categories(user_id, lower(name))` unique, `budgets(user_id, category_id)` unique, `savings_goals(user_id)`.

## Row Level Security

Every table has RLS enabled. Policies are `to authenticated` and use `(select auth.uid())`:

* `profiles`: SELECT, UPDATE where `id = auth.uid()` (insert by trigger only, delete by cascade)
* `user_settings`: SELECT, INSERT, UPDATE where `user_id = auth.uid()`
* `categories`, `transactions`, `budgets`, `savings_goals`, `recurring_transactions`:
  SELECT / INSERT / UPDATE / DELETE where `user_id = auth.uid()` (INSERT and UPDATE use `WITH CHECK`)
* The `anon` role has all table privileges revoked.

## Server-side validation & sanitising
* CHECK constraints on every enum, amount range, text length, colour and date range.
* `BEFORE INSERT/UPDATE` triggers trim whitespace and strip control characters from free text and reject blank names/descriptions.

## Functions (RPC)
| Function | Security | Purpose |
| --- | --- | --- |
| `record_recurring_occurrence(p_recurring_id, p_date)` | invoker (RLS applies) | Called only when the user clicks **Confirm**. Inserts one transaction and advances `next_due_date`. Fails if paused. |
| `skip_recurring_occurrence(p_recurring_id)` | invoker | Advances `next_due_date` without recording. |
| `delete_my_account(confirm_email)` | definer, `search_path=''` | Deletes the caller's rows and their `auth.users` record. Requires the caller's own email as confirmation. No service-role key needed in the app. |
| `handle_new_user()` | definer, trigger only | Creates an empty profile and default settings. Not callable by clients. |
