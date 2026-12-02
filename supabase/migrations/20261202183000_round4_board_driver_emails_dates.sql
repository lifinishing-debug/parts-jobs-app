-- Applied 2026-12-02. Parts Board, driver view data, emails, short names, due dates, paperwork dates.
create table if not exists public.board_stages (
  id uuid primary key default gen_random_uuid(),
  key text unique,
  name text not null,
  color text not null default '#e6e7ea',
  dashed boolean not null default false,
  sort int not null default 50,
  created_at timestamptz default now()
);
insert into public.board_stages (key, name, color, dashed, sort) values
  ('new', 'New / unassigned', '#ffffff', true, 0),
  ('atv', 'At vendor', '#e6e7ea', false, 10),
  ('ready', 'Ready / picked up', '#2e8b22', false, 20),
  ('problem', 'Problem', '#d52b1e', false, 30),
  ('done', 'Delivered', '#ffffff', false, 99)
on conflict (key) do nothing;
create table if not exists public.board_items (
  id uuid primary key default gen_random_uuid(),
  job_part_id uuid not null unique references public.job_parts(id) on delete cascade,
  stage_id uuid references public.board_stages(id) on delete set null,
  loc text not null default 'pool' check (loc in ('pool','vendor','day','cleared')),
  vendor_id uuid references public.vendors(id) on delete set null,
  day date,
  slot int,
  updated_at timestamptz default now()
);
create table if not exists public.board_entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('stop','personal')),
  vendor_id uuid references public.vendors(id) on delete cascade,
  label text,
  day date not null,
  slot int not null default 0,
  repeat text not null default '' check (repeat in ('','weekly','biweekly','monthly','yearly')),
  created_at timestamptz default now()
);
create table if not exists public.board_days (
  day date primary key,
  slots int not null default 12
);
create or replace function public.board_add_line() returns trigger
language plpgsql set search_path = public as $$
begin
  insert into public.board_items (job_part_id, stage_id, loc)
  values (new.id, (select id from public.board_stages where key = 'new'), 'pool')
  on conflict (job_part_id) do nothing;
  return null;
end $$;
create trigger job_parts_board_add after insert on public.job_parts
  for each row execute function public.board_add_line();
insert into public.board_items (job_part_id, stage_id, loc)
select l.id, (select id from public.board_stages where key = 'new'), 'pool' from public.job_parts l
on conflict (job_part_id) do nothing;
alter table public.board_stages enable row level security;
alter table public.board_items enable row level security;
alter table public.board_entries enable row level security;
alter table public.board_days enable row level security;
create policy "Allow public all" on public.board_stages for all to public using (true) with check (true);
create policy "Allow public all" on public.board_items for all to public using (true) with check (true);
create policy "Allow public all" on public.board_entries for all to public using (true) with check (true);
create policy "Allow public all" on public.board_days for all to public using (true) with check (true);
alter table public.customers add column if not exists emails jsonb not null default '[]'::jsonb;
alter table public.vendors add column if not exists emails jsonb not null default '[]'::jsonb;
update public.customers set emails = jsonb_build_array(jsonb_build_object('email', email, 'label', '', 'main', true)) where email is not null and emails = '[]'::jsonb;
update public.vendors set emails = jsonb_build_array(jsonb_build_object('email', email, 'label', '', 'main', true)) where email is not null and emails = '[]'::jsonb;
alter table public.vendors add column if not exists short_name text;
alter table public.finishes add column if not exists short_name text;
alter table public.jobs add column if not exists due_date date, add column if not exists paper_date date;
alter table public.job_parts add column if not exists due_date date;
alter table public.vendor_pos add column if not exists po_date date;
update public.vendor_pos set po_date = (created_at at time zone 'America/New_York')::date where po_date is null;
