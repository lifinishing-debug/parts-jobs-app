-- vendor due date per job line
alter table public.job_parts add column if not exists vendor_due_date date;

-- Google-style calendar entries
alter table public.board_entries
  add column if not exists color text,
  add column if not exists notes text,
  add column if not exists repeat_interval integer not null default 1,
  add column if not exists repeat_unit text,
  add column if not exists repeat_end date,
  add column if not exists skip_dates date[] not null default '{}';
alter table public.board_entries drop constraint if exists board_entries_repeat_check;
alter table public.board_entries add constraint board_entries_repeat_check
  check (repeat = any (array['', 'daily', 'weekdays', 'weekly', 'biweekly', 'monthly', 'yearly', 'custom']));
alter table public.board_entries add constraint board_entries_repeat_unit_check
  check (repeat_unit is null or repeat_unit = any (array['day', 'week', 'month', 'year']));

-- maintenance log
create table if not exists public.maintenance (
  id uuid primary key default gen_random_uuid(),
  done_on date not null default current_date,
  item text not null,
  work_done text,
  cost numeric(12,2),
  done_by text,
  notes text,
  next_due date,
  next_done boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.maintenance enable row level security;
drop policy if exists "Allow public all" on public.maintenance;
create policy "Allow public all" on public.maintenance for all using (true) with check (true);
