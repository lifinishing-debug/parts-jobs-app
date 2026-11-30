-- Applied 2026-11-29 (Eastern). Managed list of finishes, edited in Settings.
create table if not exists public.finishes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz default now()
);
create unique index if not exists finishes_name_key on public.finishes (lower(trim(name)));
alter table public.finishes enable row level security;
create policy "Allow public all" on public.finishes for all to public using (true) with check (true);
insert into public.finishes (name)
select distinct on (lower(trim(f))) trim(f) from (
  select finish as f from public.parts where finish is not null and trim(finish) <> ''
  union all
  select finish from public.job_parts where finish is not null and trim(finish) <> ''
) x
order by lower(trim(f)), f
on conflict do nothing;
