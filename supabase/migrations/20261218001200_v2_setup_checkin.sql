-- Payday, quick setup, morning check-in and "delete my data".
alter table public.user_settings
  add column if not exists payday_day smallint check (payday_day is null or payday_day between 1 and 31),
  add column if not exists monthly_income numeric(14, 2) check (monthly_income is null or (monthly_income >= 0 and monthly_income < 1000000000000)),
  add column if not exists onboarded_at timestamptz,
  add column if not exists morning_checkin boolean not null default false;

alter table public.push_subscriptions add column if not exists last_checkin_on date;

-- People who already use the app skip the new setup screen.
update public.user_settings us set onboarded_at = now()
where us.onboarded_at is null and exists (select 1 from public.transactions t where t.user_id = us.user_id);

-- Daily morning check-in: for devices whose owner opted in, returns the minimum data needed to work
-- out "safe to spend today" and the next bill. Token-guarded like due_push_jobs(); marks each device
-- so a retry on the same local day sends nothing.
create or replace function public.checkin_jobs(p_token text)
returns table (endpoint text, p256dh text, auth text, local_day date, data json)
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  v_day date;
begin
  if p_token is null or not exists (
    select 1 from public.cron_tokens t
    where t.name = 'due_alerts' and t.token_sha256 = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  ) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  for s in
    select ps.*, us.currency, us.payday_day, us.monthly_income, us.split_savings
    from public.push_subscriptions ps
    join public.user_settings us on us.user_id = ps.user_id and us.morning_checkin
  loop
    begin
      v_day := (now() at time zone s.time_zone)::date;
    exception when others then
      v_day := (now() at time zone 'UTC')::date;
    end;
    if s.last_checkin_on is not null and s.last_checkin_on >= v_day then
      continue;
    end if;
    update public.push_subscriptions set last_checkin_on = v_day where id = s.id;
    endpoint := s.endpoint;
    p256dh := s.p256dh;
    auth := s.auth;
    local_day := v_day;
    data := json_build_object(
      'currency', s.currency,
      'payday_day', s.payday_day,
      'monthly_income', s.monthly_income,
      'split_savings', s.split_savings,
      'transactions', coalesce((select json_agg(json_build_object('type', t.type, 'amount', t.amount, 'transaction_date', t.transaction_date))
        from public.transactions t where t.user_id = s.user_id and t.transaction_date >= v_day - 130), '[]'::json),
      'recurring', coalesce((select json_agg(json_build_object('is_active', r.is_active, 'type', r.type, 'amount', r.amount, 'next_due_date', r.next_due_date, 'frequency', r.frequency, 'end_date', r.end_date, 'description', r.description))
        from public.recurring_transactions r where r.user_id = s.user_id and r.is_active), '[]'::json),
      'debts', coalesce((select json_agg(json_build_object('id', d.id, 'name', d.name, 'balance', d.balance, 'min_payment', d.min_payment, 'due_day', d.due_day, 'remind_days', d.remind_days, 'last_paid_on', d.last_paid_on, 'created_at', d.created_at))
        from public.debts d where d.user_id = s.user_id and d.due_day is not null), '[]'::json)
    );
    return next;
  end loop;
end;
$$;
revoke all on function public.checkin_jobs(text) from public, anon, authenticated;
grant execute on function public.checkin_jobs(text) to anon;

-- Deletes all of the caller's records but keeps the account and settings. Runs with the caller's
-- rights (RLS applies) in one transaction. The caller must type DELETE.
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
  delete from public.categories where user_id = v_uid;
  delete from public.calendar_feeds where user_id = v_uid;
  update public.user_settings set onboarded_at = null, cash_savings = null, monthly_income = null, payday_day = null where user_id = v_uid;
end;
$$;
revoke all on function public.delete_my_data(text) from public, anon;
grant execute on function public.delete_my_data(text) to authenticated;
