-- Private calendar subscription link per user (Apple / Google / Outlook calendars poll it).
-- The 64-character random token in the URL is the only credential; the user can reset it.
create table if not exists public.calendar_feeds (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now()
);
alter table public.calendar_feeds enable row level security;
drop policy if exists "feeds_select_own" on public.calendar_feeds;
create policy "feeds_select_own" on public.calendar_feeds for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "feeds_insert_own" on public.calendar_feeds;
create policy "feeds_insert_own" on public.calendar_feeds for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "feeds_delete_own" on public.calendar_feeds;
create policy "feeds_delete_own" on public.calendar_feeds for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.calendar_feeds from anon;
grant select, insert, delete on public.calendar_feeds to authenticated;

-- Returns only what the calendar needs, for the owner of a valid feed token.
create or replace function public.calendar_feed_data(p_token text)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  if p_token is null or char_length(p_token) <> 64 then
    return null;
  end if;
  select f.user_id into v_uid from public.calendar_feeds f where f.token = p_token;
  if v_uid is null then
    return null;
  end if;
  return json_build_object(
    'currency', coalesce((select s.currency from public.user_settings s where s.user_id = v_uid), 'USD'),
    'debts', coalesce((select json_agg(json_build_object('id', d.id, 'name', d.name, 'due_day', d.due_day, 'min_payment', d.min_payment))
                       from public.debts d where d.user_id = v_uid and d.due_day is not null and d.balance > 0), '[]'::json),
    'bills', coalesce((select json_agg(json_build_object('id', r.id, 'description', r.description, 'amount', r.amount, 'frequency', r.frequency, 'next_due_date', r.next_due_date, 'end_date', r.end_date))
                       from public.recurring_transactions r where r.user_id = v_uid and r.is_active and r.type = 'expense'), '[]'::json)
  );
end;
$$;
revoke all on function public.calendar_feed_data(text) from public, anon, authenticated;
grant execute on function public.calendar_feed_data(text) to anon, authenticated;
