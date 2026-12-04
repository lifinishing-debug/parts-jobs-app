-- Materials list (picked on parts like finishes) and an Issue flag on job lines (red tag, like HOT).
create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists materials_name_lower on public.materials (lower(name));
alter table public.materials enable row level security;
create policy "Allow public all" on public.materials for all using (true) with check (true);
insert into public.materials (name) values ('6061'), ('6061-T6'), ('5052'), ('7075'), ('2024'), ('303 Stainless'), ('304 Stainless'), ('316 Stainless'), ('Steel')
  on conflict do nothing;
insert into public.materials (name) select distinct trim(material) from public.parts where coalesce(trim(material),'') <> '' on conflict do nothing;
alter table public.job_parts add column if not exists issue boolean not null default false;
alter publication supabase_realtime add table public.materials;
-- The "Issue" board stage is replaced by the Issue flag:
-- delete from public.board_stages where key = 'problem';
