-- New HUD design: dark is the default appearance (users can still pick light or system).
alter table public.user_settings alter column theme set default 'dark';
update public.user_settings set theme = 'dark' where theme = 'system';
