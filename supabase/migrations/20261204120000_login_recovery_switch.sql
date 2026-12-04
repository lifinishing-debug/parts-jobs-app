-- Recovery switch: if everyone is locked out, the Supabase account owner sets open = true
-- (Table Editor → login_recovery). The app then shows the setup screen once so a new office
-- account can be made; making it turns the switch back off automatically.
create table if not exists public.login_recovery (
  id int primary key default 1 check (id = 1),
  open boolean not null default false,
  note text default 'Set open to true ONLY if nobody can sign in. The app will show a screen to create a new office account, then this turns itself off.',
  updated_at timestamptz not null default now()
);
insert into public.login_recovery (id) values (1) on conflict (id) do nothing;
alter table public.login_recovery enable row level security;

create or replace function public.setup_state() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not exists (select 1 from public.profiles) then 'first'
    when (select open from public.login_recovery where id = 1) then 'recovery'
    else null end
$$;
grant execute on function public.setup_state() to anon, authenticated;
