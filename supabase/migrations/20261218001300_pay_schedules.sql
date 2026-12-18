-- Pay schedules: monthly, twice a month, every 2 weeks, weekly. Adds columns only and
-- updates checkin_jobs() to pass the schedule along.
alter table public.user_settings
  add column if not exists pay_frequency text not null default 'monthly' check (pay_frequency in ('monthly', 'twice_monthly', 'biweekly', 'weekly')),
  add column if not exists payday_day2 smallint check (payday_day2 is null or payday_day2 between 1 and 31),
  add column if not exists pay_weekday smallint check (pay_weekday is null or pay_weekday between 0 and 6),
  add column if not exists pay_anchor date;

-- monthly_income stays the usual pay per month; the app shows and asks for it per payday.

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
    select ps.*, us.currency, us.payday_day, us.payday_day2, us.pay_frequency, us.pay_weekday, us.pay_anchor, us.monthly_income, us.split_savings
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
      'payday_day2', s.payday_day2,
      'pay_frequency', s.pay_frequency,
      'pay_weekday', s.pay_weekday,
      'pay_anchor', s.pay_anchor,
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
