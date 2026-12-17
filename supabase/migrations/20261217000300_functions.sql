-- RPC functions used by the app.

-- Advance a date by one period of the given frequency.
create or replace function public.next_occurrence(d date, freq text)
returns date
language sql
immutable
set search_path = ''
as $$
  select case freq
    when 'weekly' then d + 7
    when 'biweekly' then d + 14
    when 'monthly' then (d + interval '1 month')::date
    when 'quarterly' then (d + interval '3 months')::date
    when 'annually' then (d + interval '1 year')::date
  end;
$$;

-- Record ONE occurrence of a recurring schedule, after the user confirms it in the UI.
-- Runs as the calling user (security invoker), so RLS applies.
create or replace function public.record_recurring_occurrence(p_recurring_id uuid, p_date date default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.recurring_transactions;
  v_date date;
  v_id uuid;
begin
  select * into r from public.recurring_transactions
   where id = p_recurring_id and user_id = (select auth.uid())
   for update;
  if not found then
    raise exception 'Recurring schedule not found';
  end if;
  if not r.is_active then
    raise exception 'Schedule is paused';
  end if;
  v_date := coalesce(p_date, r.next_due_date);

  insert into public.transactions (user_id, type, amount, category_id, description, transaction_date,
                                   payment_method, notes, recurring_id)
  values (r.user_id, r.type, r.amount, r.category_id, r.description, v_date,
          r.payment_method, r.notes, r.id)
  returning id into v_id;

  update public.recurring_transactions
     set last_recorded_date = v_date,
         next_due_date = public.next_occurrence(r.next_due_date, r.frequency),
         is_active = case when r.end_date is not null
                           and public.next_occurrence(r.next_due_date, r.frequency) > r.end_date
                          then false else r.is_active end
   where id = r.id;
  return v_id;
end;
$$;

-- Skip one occurrence without recording a transaction.
create or replace function public.skip_recurring_occurrence(p_recurring_id uuid)
returns date
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.recurring_transactions;
  v_next date;
begin
  select * into r from public.recurring_transactions
   where id = p_recurring_id and user_id = (select auth.uid())
   for update;
  if not found then
    raise exception 'Recurring schedule not found';
  end if;
  v_next := public.next_occurrence(r.next_due_date, r.frequency);
  update public.recurring_transactions
     set next_due_date = v_next,
         is_active = case when r.end_date is not null and v_next > r.end_date then false else r.is_active end
   where id = r.id;
  return v_next;
end;
$$;

-- Permanently delete the calling user's account and all their data (FK cascades).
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
  delete from public.categories where user_id = v_uid;
  delete from public.user_settings where user_id = v_uid;
  delete from public.profiles where id = v_uid;
  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.record_recurring_occurrence(uuid, date) from public, anon;
revoke all on function public.skip_recurring_occurrence(uuid) from public, anon;
revoke all on function public.delete_my_account(text) from public, anon;
grant execute on function public.record_recurring_occurrence(uuid, date) to authenticated;
grant execute on function public.skip_recurring_occurrence(uuid) to authenticated;
grant execute on function public.delete_my_account(text) to authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.handle_user_email_change() from public, anon, authenticated;
