-- My Expense Tracker: core schema
-- Safe to apply on a fresh project. Uses IF NOT EXISTS where possible.
-- No financial data is inserted by any migration.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Strip control characters and trim whitespace from free text.
create or replace function public.clean_text(val text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(regexp_replace(val, '[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]', '', 'g')), '');
$$;

-- ---------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text check (display_name is null or char_length(display_name) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------
-- user_settings
-- ---------------------------------------------------------------
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  currency char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  date_format text not null default 'MM/dd/yyyy'
    check (date_format in ('MM/dd/yyyy', 'dd/MM/yyyy', 'yyyy-MM-dd', 'MMM d, yyyy', 'd MMM yyyy')),
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 50),
  kind text not null default 'expense' check (kind in ('expense', 'income', 'both')),
  color text not null default '#6366f1' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint categories_id_user_unique unique (id, user_id)
);
create unique index if not exists categories_user_name_unique
  on public.categories (user_id, lower(name));

-- ---------------------------------------------------------------
-- recurring_transactions (schedules only; never auto-posted)
-- ---------------------------------------------------------------
create table if not exists public.recurring_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('income', 'expense')),
  amount numeric(12, 2) not null check (amount > 0 and amount < 10000000000),
  category_id uuid,
  description text not null check (char_length(description) between 1 and 200),
  payment_method text check (payment_method is null or char_length(payment_method) <= 50),
  notes text check (notes is null or char_length(notes) <= 1000),
  frequency text not null check (frequency in ('weekly', 'biweekly', 'monthly', 'quarterly', 'annually')),
  start_date date not null,
  next_due_date date not null,
  end_date date,
  is_active boolean not null default true,
  last_recorded_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint recurring_end_after_start check (end_date is null or end_date >= start_date),
  constraint recurring_id_user_unique unique (id, user_id),
  constraint recurring_category_fk foreign key (category_id, user_id)
    references public.categories (id, user_id) on delete set null (category_id)
);
create index if not exists recurring_user_due_idx
  on public.recurring_transactions (user_id, is_active, next_due_date);
create index if not exists recurring_category_idx
  on public.recurring_transactions (category_id);

-- ---------------------------------------------------------------
-- transactions
-- ---------------------------------------------------------------
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('income', 'expense')),
  amount numeric(12, 2) not null check (amount > 0 and amount < 10000000000),
  category_id uuid,
  description text not null check (char_length(description) between 1 and 200),
  transaction_date date not null,
  payment_method text check (payment_method is null or char_length(payment_method) <= 50),
  notes text check (notes is null or char_length(notes) <= 1000),
  recurring_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transactions_date_range check (transaction_date between date '1900-01-01' and date '2200-12-31'),
  constraint transactions_category_fk foreign key (category_id, user_id)
    references public.categories (id, user_id) on delete set null (category_id),
  constraint transactions_recurring_fk foreign key (recurring_id, user_id)
    references public.recurring_transactions (id, user_id) on delete set null (recurring_id)
);
create index if not exists transactions_user_date_idx
  on public.transactions (user_id, transaction_date desc);
create index if not exists transactions_user_type_date_idx
  on public.transactions (user_id, type, transaction_date);
create index if not exists transactions_category_idx
  on public.transactions (category_id);
create index if not exists transactions_recurring_idx
  on public.transactions (recurring_id);

-- ---------------------------------------------------------------
-- budgets (monthly; category_id null = overall monthly budget)
-- ---------------------------------------------------------------
create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  category_id uuid,
  amount numeric(12, 2) not null check (amount > 0 and amount < 10000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Deleting a category deletes its category budget.
  constraint budgets_category_fk foreign key (category_id, user_id)
    references public.categories (id, user_id) on delete cascade
);
create unique index if not exists budgets_user_category_unique
  on public.budgets (user_id, category_id) nulls not distinct;
create index if not exists budgets_category_idx on public.budgets (category_id);

-- ---------------------------------------------------------------
-- savings_goals
-- ---------------------------------------------------------------
create table if not exists public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  target_amount numeric(12, 2) not null check (target_amount > 0 and target_amount < 10000000000),
  current_amount numeric(12, 2) not null default 0 check (current_amount >= 0 and current_amount < 10000000000),
  target_date date,
  description text check (description is null or char_length(description) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists savings_goals_user_idx on public.savings_goals (user_id);
