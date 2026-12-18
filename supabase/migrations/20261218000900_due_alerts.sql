-- EMI / card / loan due-date alerts.
-- * debts.remind_days: how many days before the due day to send a heads-up (0 = only on the day).
-- * debts.last_paid_on: set when the user taps "Mark paid"; that month's alert stops.
-- * push_subscriptions: one row per device that turned on phone alerts (Web Push).
-- * due_push_jobs(): called once a day by the Vercel cron with a secret token. It is the only way to
--   read other users' subscriptions, it returns only what a notification needs, and it checks the
--   token against a SHA-256 hash stored in a table no client role can read.

alter table public.debts
  add column if not exists remind_days smallint not null default 1 check (remind_days between 0 and 10),
  add column if not exists last_paid_on date;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  time_zone text not null default 'UTC' check (char_length(time_zone) <= 64),
  last_sent_on date,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
drop policy if exists "push_select_own" on public.push_subscriptions;
create policy "push_select_own" on public.push_subscriptions for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "push_insert_own" on public.push_subscriptions;
create policy "push_insert_own" on public.push_subscriptions for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "push_update_own" on public.push_subscriptions;
create policy "push_update_own" on public.push_subscriptions for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "push_delete_own" on public.push_subscriptions;
create policy "push_delete_own" on public.push_subscriptions for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- Hash of the cron token. RLS on with no policies and no grants: only the definer functions read it.
create table if not exists public.cron_tokens (
  name text primary key,
  token_sha256 text not null
);
alter table public.cron_tokens enable row level security;
revoke all on public.cron_tokens from anon, authenticated;

-- Due date of a debt in the month containing d (clamped to the month's last day, e.g. 31 -> 30 Nov).
create or replace function public.due_in_month(due_day int, d date)
returns date
language sql
immutable
set search_path = ''
as $$
  select make_date(extract(year from d)::int, extract(month from d)::int,
    least(due_day, extract(day from (date_trunc('month', d) + interval '1 month - 1 day'))::int));
$$;

create or replace function public.due_push_jobs(p_token text)
returns table (endpoint text, p256dh text, auth text, title text, body text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  local_day date;
  lines text[];
  n_today int;
begin
  if p_token is null or not exists (
    select 1 from public.cron_tokens t
    where t.name = 'due_alerts' and t.token_sha256 = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  ) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  for s in select ps.* from public.push_subscriptions ps loop
    begin
      local_day := (now() at time zone s.time_zone)::date;
    exception when others then
      local_day := (now() at time zone 'UTC')::date;
    end;
    if s.last_sent_on is not null and s.last_sent_on >= local_day then
      continue; -- already notified today
    end if;

    select array_agg(x.line order by x.due), count(*) filter (where x.due = local_day)
      into lines, n_today
    from (
      -- Debts: this month's due date, or next month's when the heads-up window crosses the month end.
      select d.name || ' ' ||
               case when dd.due = local_day then 'is due today'
                    when dd.due = local_day + 1 then 'is due tomorrow'
                    else 'is due on ' || to_char(dd.due, 'FMDD Mon') end ||
               case when d.min_payment > 0 then ' (' || trim(to_char(d.min_payment, 'FM999G999G999G990D00')) || ')' else '' end as line,
             dd.due
      from public.debts d
      cross join lateral (
        select due from (values
          (public.due_in_month(d.due_day, local_day)),
          (public.due_in_month(d.due_day, (local_day + interval '1 month')::date))
        ) v(due)
        where v.due >= local_day and v.due <= local_day + d.remind_days
        order by due limit 1
      ) dd
      where d.user_id = s.user_id and d.due_day is not null and d.balance > 0
        and d.created_at::date <= dd.due
        -- Paid for this cycle: marked paid after the previous due date.
        and (d.last_paid_on is null or d.last_paid_on <= public.due_in_month(d.due_day, (dd.due - interval '1 month')::date))
        and (dd.due = local_day or dd.due = local_day + d.remind_days)
      union all
      -- Recurring bills the user set up, due today.
      select r.description || ' is due today', r.next_due_date
      from public.recurring_transactions r
      where r.user_id = s.user_id and r.is_active and r.type = 'expense' and r.next_due_date = local_day
    ) x;

    if lines is null or array_length(lines, 1) is null then
      continue;
    end if;

    update public.push_subscriptions set last_sent_on = local_day where id = s.id;
    endpoint := s.endpoint;
    p256dh := s.p256dh;
    auth := s.auth;
    title := case when n_today > 0 then 'Payment due today' else 'Payment coming up' end;
    body := array_to_string(lines[1:4], E'\n') || case when array_length(lines, 1) > 4 then E'\n+' || (array_length(lines, 1) - 4) || ' more' else '' end;
    return next;
  end loop;
end;
$$;

-- Lets the cron remove a device whose push subscription expired (push service answered 404/410).
create or replace function public.drop_push_subscription(p_token text, p_endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_token is null or not exists (
    select 1 from public.cron_tokens t
    where t.name = 'due_alerts' and t.token_sha256 = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  ) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
end;
$$;

revoke all on function public.due_push_jobs(text) from public, anon, authenticated;
revoke all on function public.drop_push_subscription(text, text) from public, anon, authenticated;
grant execute on function public.due_push_jobs(text) to anon;
grant execute on function public.drop_push_subscription(text, text) to anon;
