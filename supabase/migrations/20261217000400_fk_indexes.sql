-- Cover composite foreign keys (column order matches the FK) for faster cascades/lookups.
drop index if exists public.transactions_category_idx;
drop index if exists public.transactions_recurring_idx;
drop index if exists public.recurring_category_idx;
drop index if exists public.budgets_category_idx;
create index if not exists transactions_category_user_idx on public.transactions (category_id, user_id);
create index if not exists transactions_recurring_user_idx on public.transactions (recurring_id, user_id);
create index if not exists recurring_category_user_idx on public.recurring_transactions (category_id, user_id);
create index if not exists budgets_category_user_idx on public.budgets (category_id, user_id);
