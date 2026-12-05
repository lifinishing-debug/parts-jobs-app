-- Calendar card history: who moved a card, changed a part's status, marked HOT/issue, or added/removed a calendar item.
-- Written by the database itself (triggers), so nothing can skip it. Each row is ~200 bytes.
create table if not exists public.card_history (
  id bigserial primary key,
  at timestamptz not null default now(),
  who_id uuid,
  who_name text,
  job_id uuid,          -- job cards (board items / job lines)
  entry_id uuid,        -- calendar items (stops, personal, maintenance)
  part_label text,
  action text not null, -- moved | status | hot | issue | added | removed | edited
  detail text
);
create index if not exists card_history_job on public.card_history (job_id, at desc);
create index if not exists card_history_entry on public.card_history (entry_id, at desc);
create index if not exists card_history_at on public.card_history (at desc);
alter table public.card_history enable row level security;
drop policy if exists "signed in reads card history" on public.card_history;
create policy "signed in reads card history" on public.card_history for select to authenticated using (public.my_role() is not null);
-- no insert/update/delete rules: only the triggers below (running as the owner) write it

create or replace function public.ch_who() returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select display_name from public.profiles where id = auth.uid()), 'Someone')
$$;
create or replace function public.ch_day(d date) returns text language sql stable set search_path = '' as $$
  select trim(to_char(d, 'Dy Mon FMDD'))
$$;
create or replace function public.ch_place(loc text, vid uuid, d date) returns text language sql stable security definer set search_path = '' as $$
  select case
    when loc = 'day' and d is not null then public.ch_day(d)
    when loc = 'vendor' and vid is not null then coalesce((select coalesce(nullif(short_name, ''), name) from public.vendors where id = vid), 'a vendor')
    when loc = 'cleared' then 'off the calendar'
    else 'Unassigned' end
$$;

create or replace function public.ch_board_items() returns trigger language plpgsql security definer set search_path = '' as $$
declare jpid uuid; jid uuid; lbl text; who text := public.ch_who();
begin
  if tg_op = 'DELETE' then jpid := old.job_part_id; else jpid := new.job_part_id; end if;
  select jp.job_id, p.part_number into jid, lbl from public.job_parts jp left join public.parts p on p.id = jp.part_id where jp.id = jpid;
  if jid is null then return null; end if; -- the job itself was deleted
  if tg_op = 'INSERT' then
    insert into public.card_history (who_id, who_name, job_id, part_label, action, detail) values (auth.uid(), who, jid, lbl, 'added', 'Added to ' || public.ch_place(new.loc, new.vendor_id, new.day));
  elsif tg_op = 'DELETE' then
    insert into public.card_history (who_id, who_name, job_id, part_label, action, detail) values (auth.uid(), who, jid, lbl, 'removed', 'Removed from the calendar');
  else
    if new.stage_id is distinct from old.stage_id then
      insert into public.card_history (who_id, who_name, job_id, part_label, action, detail)
      values (auth.uid(), who, jid, lbl, 'status', 'Status → ' || coalesce((select name from public.board_stages where id = new.stage_id), '—'));
    end if;
    if new.loc is distinct from old.loc or new.day is distinct from old.day or new.vendor_id is distinct from old.vendor_id then
      insert into public.card_history (who_id, who_name, job_id, part_label, action, detail)
      values (auth.uid(), who, jid, lbl, 'moved', 'Moved to ' || public.ch_place(new.loc, new.vendor_id, new.day));
    end if;
  end if;
  return null;
end $$;

create or replace function public.ch_job_parts() returns trigger language plpgsql security definer set search_path = '' as $$
declare lbl text; who text := public.ch_who();
begin
  if new.hot is not distinct from old.hot and new.issue is not distinct from old.issue then return null; end if;
  select part_number into lbl from public.parts where id = new.part_id;
  if new.hot is distinct from old.hot then
    insert into public.card_history (who_id, who_name, job_id, part_label, action, detail) values (auth.uid(), who, new.job_id, lbl, 'hot', case when new.hot then 'Marked HOT' else 'HOT removed' end);
  end if;
  if new.issue is distinct from old.issue then
    insert into public.card_history (who_id, who_name, job_id, part_label, action, detail) values (auth.uid(), who, new.job_id, lbl, 'issue', case when new.issue then 'Marked issue' else 'Issue cleared' end);
  end if;
  return null;
end $$;

create or replace function public.ch_board_entries() returns trigger language plpgsql security definer set search_path = '' as $$
declare who text := public.ch_who();
begin
  if tg_op = 'INSERT' then
    insert into public.card_history (who_id, who_name, entry_id, part_label, action, detail) values (auth.uid(), who, new.id, new.label, 'added', 'Added on ' || public.ch_day(new.day));
  elsif tg_op = 'DELETE' then
    insert into public.card_history (who_id, who_name, entry_id, part_label, action, detail) values (auth.uid(), who, old.id, old.label, 'removed', 'Deleted');
  else
    if new.day is distinct from old.day then
      insert into public.card_history (who_id, who_name, entry_id, part_label, action, detail) values (auth.uid(), who, new.id, new.label, 'moved', 'Moved to ' || public.ch_day(new.day));
    end if;
    if new.label is distinct from old.label or new.notes is distinct from old.notes or new.color is distinct from old.color
       or new.vendor_id is distinct from old.vendor_id or new.repeat is distinct from old.repeat or new.skip_dates is distinct from old.skip_dates then
      insert into public.card_history (who_id, who_name, entry_id, part_label, action, detail) values (auth.uid(), who, new.id, new.label, 'edited',
        case when new.skip_dates is distinct from old.skip_dates and new.label is not distinct from old.label and new.notes is not distinct from old.notes then 'Changed which repeats show'
             when new.label is distinct from old.label then 'Renamed from “' || coalesce(old.label, '') || '”'
             when new.notes is distinct from old.notes then 'Notes changed'
             else 'Edited' end);
    end if;
  end if;
  return null;
end $$;

drop trigger if exists card_history_items on public.board_items;
create trigger card_history_items after insert or update or delete on public.board_items for each row execute function public.ch_board_items();
drop trigger if exists card_history_lines on public.job_parts;
create trigger card_history_lines after update of hot, issue on public.job_parts for each row execute function public.ch_job_parts();
drop trigger if exists card_history_entries on public.board_entries;
create trigger card_history_entries after insert or update or delete on public.board_entries for each row execute function public.ch_board_entries();

revoke execute on function public.ch_who(), public.ch_place(text, uuid, date), public.ch_board_items(), public.ch_job_parts(), public.ch_board_entries() from public, anon, authenticated;
