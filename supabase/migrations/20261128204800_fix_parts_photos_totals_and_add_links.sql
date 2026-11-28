-- Applied to Supabase project klujagzzjrtyoaxhciko on 2026-11-28.
-- Rollback script is kept with the backups (2026-11-28_1548_pre-db-fixes/rollback.sql).

-- 1. Parts belong to a customer; part numbers unique per customer
alter table public.parts add column if not exists customer_id uuid references public.customers(id) on delete set null;
alter table public.parts drop constraint if exists parts_part_number_key;
create unique index if not exists parts_customer_part_number_key
  on public.parts (coalesce(customer_id, '00000000-0000-0000-0000-000000000000'::uuid), part_number);

-- 2. Parts can be added, edited, removed (same open rules as other tables until login is added)
create policy "Allow public insert" on public.parts for insert to public with check (true);
create policy "Allow public update" on public.parts for update to public using (true) with check (true);
create policy "Allow public delete" on public.parts for delete to public using (true);
create policy "Allow public update" on public.customers for update to public using (true) with check (true);
create policy "Allow public update" on public.vendors for update to public using (true) with check (true);

-- 3. Photos: deleting removes the file; photos can be tied to a job (receiving)
alter table public.part_photos add column if not exists job_id uuid references public.jobs(id) on delete set null;
create policy "Allow public update" on public.part_photos for update to public using (true) with check (true);
create policy "Allow public deletes" on storage.objects for delete to public using (bucket_id = 'part-photos');

-- 4. Job status: open -> invoiced
update public.jobs set status = 'invoiced' where status = 'closed';
update public.jobs set status = 'open' where status not in ('open','invoiced');
alter table public.jobs alter column status set default 'open';
alter table public.jobs add constraint jobs_status_check check (status in ('open','invoiced'));

-- 5. Job totals always match their part lines
create or replace function public.recalc_job_totals() returns trigger
language plpgsql set search_path = public as $$
declare jid uuid;
begin
  for jid in
    select distinct x from unnest(array[
      case when tg_op <> 'INSERT' then old.job_id end,
      case when tg_op <> 'DELETE' then new.job_id end]) as x
    where x is not null
  loop
    update public.jobs set
      customer_total = coalesce((select sum(quantity * coalesce(customer_price,0)) from public.job_parts where job_id = jid), 0),
      vendor_total   = coalesce((select sum(quantity * coalesce(vendor_price,0))   from public.job_parts where job_id = jid), 0),
      updated_at = now()
    where id = jid;
  end loop;
  return null;
end $$;

create trigger job_parts_recalc_totals
  after insert or update or delete on public.job_parts
  for each row execute function public.recalc_job_totals();

update public.jobs j set
  customer_total = coalesce((select sum(quantity * coalesce(customer_price,0)) from public.job_parts where job_id = j.id), 0),
  vendor_total   = coalesce((select sum(quantity * coalesce(vendor_price,0))   from public.job_parts where job_id = j.id), 0);
