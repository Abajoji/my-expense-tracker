-- Triggers, input sanitisation, new-user bootstrap and Row Level Security.

-- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['profiles','user_settings','categories','recurring_transactions','transactions','budgets','savings_goals']
  loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- Server-side sanitisation of free-text fields
create or replace function public.sanitize_money_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.description := public.clean_text(new.description);
  new.payment_method := public.clean_text(new.payment_method);
  new.notes := public.clean_text(new.notes);
  if new.description is null then
    raise exception 'Description is required' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists sanitize on public.transactions;
create trigger sanitize before insert or update on public.transactions
  for each row execute function public.sanitize_money_row();
drop trigger if exists sanitize on public.recurring_transactions;
create trigger sanitize before insert or update on public.recurring_transactions
  for each row execute function public.sanitize_money_row();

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
  end if;
  return new;
end;
$$;

drop trigger if exists sanitize on public.categories;
create trigger sanitize before insert or update on public.categories
  for each row execute function public.sanitize_named_row();
drop trigger if exists sanitize on public.savings_goals;
create trigger sanitize before insert or update on public.savings_goals
  for each row execute function public.sanitize_named_row();

create or replace function public.sanitize_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.display_name := public.clean_text(new.display_name);
  return new;
end;
$$;
drop trigger if exists sanitize on public.profiles;
create trigger sanitize before insert or update on public.profiles
  for each row execute function public.sanitize_profile();

-- New user bootstrap: creates an empty profile and default settings only.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, left(nullif(new.raw_user_meta_data ->> 'display_name', ''), 80))
  on conflict (id) do nothing;
  insert into public.user_settings (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep profile email in sync when the user changes it.
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;
drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

-- ---------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.categories enable row level security;
alter table public.recurring_transactions enable row level security;
alter table public.transactions enable row level security;
alter table public.budgets enable row level security;
alter table public.savings_goals enable row level security;

-- profiles: read/update own row only (rows are created by trigger)
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- user_settings
drop policy if exists "settings_select_own" on public.user_settings;
create policy "settings_select_own" on public.user_settings
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "settings_insert_own" on public.user_settings;
create policy "settings_insert_own" on public.user_settings
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "settings_update_own" on public.user_settings;
create policy "settings_update_own" on public.user_settings
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Full CRUD own-row policies for the remaining user-owned tables
do $$
declare t text;
begin
  foreach t in array array['categories','recurring_transactions','transactions','budgets','savings_goals']
  loop
    execute format('drop policy if exists "%s_select_own" on public.%I', t, t);
    execute format('create policy "%s_select_own" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t, t);
    execute format('drop policy if exists "%s_insert_own" on public.%I', t, t);
    execute format('create policy "%s_insert_own" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t, t);
    execute format('drop policy if exists "%s_update_own" on public.%I', t, t);
    execute format('create policy "%s_update_own" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t, t);
    execute format('drop policy if exists "%s_delete_own" on public.%I', t, t);
    execute format('create policy "%s_delete_own" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t, t);
  end loop;
end $$;

-- Anonymous role gets nothing on these tables.
revoke all on public.profiles, public.user_settings, public.categories, public.recurring_transactions,
  public.transactions, public.budgets, public.savings_goals from anon;
grant select, insert, update, delete on public.categories, public.recurring_transactions,
  public.transactions, public.budgets, public.savings_goals to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update on public.user_settings to authenticated;
