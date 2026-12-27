-- Practice investing: pretend money put into (or taken out of) a fund at a real published price.
-- No real money, broker or order is involved. Adds one table; existing data is untouched.
create table if not exists public.practice_trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('invest', 'withdraw')),
  scheme_code integer not null check (scheme_code > 0),
  scheme_name text not null check (char_length(scheme_name) between 1 and 200),
  amount numeric(14, 2) not null check (amount > 0 and amount <= 1000000000), -- rupees
  units numeric(20, 6) not null check (units > 0),
  nav numeric(16, 5) not null check (nav > 0),  -- price of one unit, in rupees
  nav_date date not null,                       -- the day that price was published for
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists practice_trades_user_idx on public.practice_trades (user_id, created_at);

-- A withdrawal can never take out more units than the user holds, even if two arrive together.
create or replace function public.check_practice_withdrawal()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_held numeric;
begin
  if new.kind = 'withdraw' then
    perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || ':' || new.scheme_code::text, 0));
    select coalesce(sum(case when t.kind = 'invest' then t.units else -t.units end), 0) into v_held
    from public.practice_trades t
    where t.user_id = new.user_id and t.scheme_code = new.scheme_code;
    if new.units > v_held then
      raise exception 'You can''t withdraw more than you have in this fund' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists check_withdrawal on public.practice_trades;
create trigger check_withdrawal before insert on public.practice_trades
  for each row execute function public.check_practice_withdrawal();

-- Own rows only. There is no update policy or grant: past trades can't be edited, only cleared.
alter table public.practice_trades enable row level security;
drop policy if exists "practice_trades_select_own" on public.practice_trades;
create policy "practice_trades_select_own" on public.practice_trades for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "practice_trades_insert_own" on public.practice_trades;
create policy "practice_trades_insert_own" on public.practice_trades for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "practice_trades_delete_own" on public.practice_trades;
create policy "practice_trades_delete_own" on public.practice_trades for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.practice_trades from anon, authenticated;
grant select, insert, delete on public.practice_trades to authenticated;

-- "Delete my data" now also clears practice trades. (Account deletion clears them through the cascade.)
create or replace function public.delete_my_data(confirm text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  if confirm is distinct from 'DELETE' then
    raise exception 'Type DELETE to confirm';
  end if;
  delete from public.transactions where user_id = v_uid;
  delete from public.recurring_transactions where user_id = v_uid;
  delete from public.budgets where user_id = v_uid;
  delete from public.savings_goals where user_id = v_uid;
  delete from public.debts where user_id = v_uid;
  delete from public.practice_trades where user_id = v_uid;
  delete from public.categories where user_id = v_uid;
  delete from public.calendar_feeds where user_id = v_uid;
  update public.user_settings set onboarded_at = null, cash_savings = null, monthly_income = null, payday_day = null where user_id = v_uid;
end;
$$;
revoke all on function public.delete_my_data(text) from public, anon;
grant execute on function public.delete_my_data(text) to authenticated;
