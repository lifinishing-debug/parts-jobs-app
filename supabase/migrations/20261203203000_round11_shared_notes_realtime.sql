-- Shared notes (office + driver)
alter table public.app_settings
  add column if not exists shared_notes text,
  add column if not exists shared_notes_at timestamptz,
  add column if not exists shared_notes_by text;

-- Live updates: send row changes on these tables to open pages
alter publication supabase_realtime add table
  public.board_items, public.board_entries, public.board_days, public.board_stages,
  public.app_settings, public.jobs, public.job_parts, public.part_photos,
  public.parts, public.customers, public.vendors, public.vendor_pos, public.finishes, public.maintenance;
