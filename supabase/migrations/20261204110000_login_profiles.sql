-- Login step 1: accounts. One row per person who can sign in.
-- role 'office' = everything; 'field' = driver page + photos page.
-- Accounts are only created/changed by the user-admin edge function (service role).
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9._-]{2,30}$'),
  display_name text not null check (length(trim(display_name)) > 0),
  role text not null check (role in ('office', 'field')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- The signed-in person's role (null if not signed in or turned off)
create or replace function public.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid() and active
$$;

-- True only before the very first account exists (shows the first-time setup screen)
create or replace function public.setup_needed() returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.profiles)
$$;
grant execute on function public.my_role() to anon, authenticated;
grant execute on function public.setup_needed() to anon, authenticated;

-- Everyone signed in can see their own account; office can see all accounts
drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select to authenticated
  using (id = auth.uid() or public.my_role() = 'office');
-- No insert/update/delete policies: only the edge function (service role) writes.
