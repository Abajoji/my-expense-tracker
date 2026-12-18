-- Money plan & grow settings (all optional, entered by the user).
alter table public.user_settings
  add column if not exists split_needs smallint not null default 50 check (split_needs between 0 and 100),
  add column if not exists split_wants smallint not null default 30 check (split_wants between 0 and 100),
  add column if not exists split_savings smallint not null default 20 check (split_savings between 0 and 100),
  add column if not exists cash_savings numeric(14, 2) check (cash_savings is null or (cash_savings >= 0 and cash_savings < 1000000000000)),
  add column if not exists risk_level text check (risk_level is null or risk_level in ('low', 'medium', 'high')),
  add column if not exists invest_years smallint check (invest_years is null or invest_years between 1 and 40);
alter table public.user_settings drop constraint if exists user_settings_split_total;
alter table public.user_settings add constraint user_settings_split_total check (split_needs + split_wants + split_savings = 100);
