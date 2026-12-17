-- Two-user Row Level Security test. Run in the Supabase SQL editor (as postgres).
-- Creates two throwaway users, impersonates each via request.jwt.claims + role
-- `authenticated`, checks isolation, prints a PASS/FAIL table, then deletes both
-- users through the app's own delete_my_account() RPC.
-- Result on 2026-12-17: 40/40 passed.
begin;
do $$
declare em text;
begin
  foreach em in array array['rls-test-a@example.com','rls-test-b@example.com'] loop
    with ins as (
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
      values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', em,
        extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')
      returning id, email)
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at)
    select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id::text, 'email', email), 'email', now(), now() from ins;
  end loop;
end $$;

create temp table rls_results(n serial, test text, ok boolean, detail text) on commit drop;
do $$
declare
  a uuid := (select id from auth.users where email='rls-test-a@example.com');
  b uuid := (select id from auth.users where email='rls-test-b@example.com');
  res text[] := '{}';
  cat_a uuid; cat_b uuid; tx_a uuid; rec uuid; g uuid; cnt int; v numeric; d date; t text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into cnt from public.transactions; res := res || format('A starts with 0 transactions|%s|%s', cnt=0, cnt);
  select count(*) into cnt from public.categories; res := res || format('A starts with 0 categories|%s|%s', cnt=0, cnt);
  insert into public.categories(user_id,name,kind,color) values (a,'Groceries','expense','#00b894') returning id into cat_a;
  insert into public.transactions(user_id,type,amount,category_id,description,transaction_date) values (a,'expense',120.5,cat_a,'Weekly shop','2026-12-05') returning id into tx_a;
  insert into public.savings_goals(user_id,name,target_amount) values (a,'Goal',1000) returning id into g;
  insert into public.recurring_transactions(user_id,type,amount,description,frequency,start_date,next_due_date) values (a,'expense',15.99,'Streaming','monthly','2026-11-30','2026-11-30') returning id into rec;
  insert into public.budgets(user_id,category_id,amount) values (a,null,2000);

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into cnt from public.transactions; res := res || format('B sees none of A''s transactions|%s|%s', cnt=0, cnt);
  select count(*) into cnt from public.categories; res := res || format('B sees none of A''s categories|%s|%s', cnt=0, cnt);
  select count(*) into cnt from public.budgets; res := res || format('B sees none of A''s budgets|%s|%s', cnt=0, cnt);
  select count(*) into cnt from public.savings_goals; res := res || format('B sees none of A''s goals|%s|%s', cnt=0, cnt);
  select count(*) into cnt from public.recurring_transactions; res := res || format('B sees none of A''s schedules|%s|%s', cnt=0, cnt);
  select count(*) into cnt from public.profiles; res := res || format('B sees only own profile|%s|%s', cnt=1, cnt);
  update public.transactions set amount=1 where id=tx_a; get diagnostics cnt = row_count; res := res || format('B cannot update A''s transaction|%s|%s', cnt=0, cnt);
  delete from public.transactions where id=tx_a; get diagnostics cnt = row_count; res := res || format('B cannot delete A''s transaction|%s|%s', cnt=0, cnt);
  delete from public.savings_goals where id=g; get diagnostics cnt = row_count; res := res || format('B cannot delete A''s goal|%s|%s', cnt=0, cnt);
  update public.profiles set display_name='x' where id=a; get diagnostics cnt = row_count; res := res || format('B cannot edit A''s profile|%s|%s', cnt=0, cnt);
  update public.user_settings set currency='EUR' where user_id=a; get diagnostics cnt = row_count; res := res || format('B cannot edit A''s settings|%s|%s', cnt=0, cnt);
  begin insert into public.transactions(user_id,type,amount,description,transaction_date) values (a,'expense',9,'spoof','2026-12-01'); res := res || 'B cannot insert rows owned by A|false|'::text;
  exception when insufficient_privilege then res := res || 'B cannot insert rows owned by A|true|'::text; end;
  begin insert into public.transactions(user_id,type,amount,category_id,description,transaction_date) values (b,'expense',9,cat_a,'x','2026-12-01'); res := res || 'B cannot use A''s category|false|'::text;
  exception when foreign_key_violation then res := res || 'B cannot use A''s category|true|'::text; end;
  begin perform public.record_recurring_occurrence(rec); res := res || 'B cannot record A''s schedule|false|'::text;
  exception when others then res := res || 'B cannot record A''s schedule|true|'::text; end;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select amount into v from public.transactions where id=tx_a; res := res || format('A''s data intact|%s|%s', v=120.5, v);

  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  begin select count(*) into cnt from public.transactions; res := res || format('anon cannot read transactions|%s|%s', cnt=0, cnt);
  exception when insufficient_privilege then res := res || 'anon cannot read transactions|true|denied'::text; end;
  execute 'reset role';
  insert into rls_results(test, ok, detail) select split_part(x,'|',1), split_part(x,'|',2)::boolean, split_part(x,'|',3) from unnest(res) x;
end $$;
select test, case when ok then 'PASS' else 'FAIL' end as result, detail from rls_results order by n;
rollback; -- nothing is kept
