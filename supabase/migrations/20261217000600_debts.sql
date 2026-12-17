-- Debts for the EMI / credit-card payoff planner. Every value is entered by the user;
-- nothing is imported or pre-filled.
create table if not exists public.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  kind text not null default 'credit_card' check (kind in ('credit_card', 'emi', 'loan', 'other')),
  balance numeric(12, 2) not null check (balance >= 0 and balance < 10000000000),
  apr numeric(6, 3) not null default 0 check (apr >= 0 and apr <= 100),
  min_payment numeric(12, 2) not null default 0 check (min_payment >= 0 and min_payment < 10000000000),
  due_day smallint check (due_day is null or due_day between 1 and 31),
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists debts_user_idx on public.debts (user_id);

-- Planner preference: extra amount per month and strategy (stored in user_settings).
alter table public.user_settings
  add column if not exists payoff_extra numeric(12, 2) not null default 0 check (payoff_extra >= 0 and payoff_extra < 10000000000),
  add column if not exists payoff_strategy text not null default 'avalanche' check (payoff_strategy in ('avalanche', 'snowball'));

drop trigger if exists set_updated_at on public.debts;
create trigger set_updated_at before update on public.debts
  for each row execute function public.set_updated_at();

create or replace function public.sanitize_named_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := public.clean_text(new.name);
  if new.name is null then
    raise exception 'Name is required' using errcode = '23514';
  end if;
  if tg_table_name = 'savings_goals' then
    new.description := public.clean_text(new.description);
  elsif tg_table_name = 'debts' then
    new.notes := public.clean_text(new.notes);
  end if;
  return new;
end;
$$;

drop trigger if exists sanitize on public.debts;
create trigger sanitize before insert or update on public.debts
  for each row execute function public.sanitize_named_row();

alter table public.debts enable row level security;
drop policy if exists "debts_select_own" on public.debts;
create policy "debts_select_own" on public.debts for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "debts_insert_own" on public.debts;
create policy "debts_insert_own" on public.debts for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "debts_update_own" on public.debts;
create policy "debts_update_own" on public.debts for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "debts_delete_own" on public.debts;
create policy "debts_delete_own" on public.debts for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.debts from anon;
grant select, insert, update, delete on public.debts to authenticated;

-- Account deletion now also clears debts (the auth.users cascade would too).
-- Requires the caller to type their own email as confirmation.
create or replace function public.delete_my_account(confirm_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  select email into v_email from auth.users where id = v_uid;
  if v_email is null or lower(btrim(confirm_email)) <> lower(v_email) then
    raise exception 'Confirmation email does not match';
  end if;
  -- Explicit deletes first (defence in depth), then the auth user (cascades the rest).
  delete from public.transactions where user_id = v_uid;
  delete from public.recurring_transactions where user_id = v_uid;
  delete from public.budgets where user_id = v_uid;
  delete from public.savings_goals where user_id = v_uid;
  delete from public.debts where user_id = v_uid;
  delete from public.categories where user_id = v_uid;
  delete from public.user_settings where user_id = v_uid;
  delete from public.profiles where id = v_uid;
  delete from auth.users where id = v_uid;
end;
$$;
