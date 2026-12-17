-- Opt-in monthly summary email. Off by default; the user turns it on in Settings.
alter table public.user_settings
  add column if not exists monthly_email boolean not null default false,
  add column if not exists last_summary_month text check (last_summary_month is null or last_summary_month ~ '^\d{4}-\d{2}$');
create index if not exists user_settings_monthly_email_idx on public.user_settings (user_id) where monthly_email;
