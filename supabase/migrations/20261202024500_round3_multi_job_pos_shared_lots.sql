-- Applied 2026-12-01 (Eastern). POs across jobs; lot charges split across jobs by normal vendor cost.
alter table public.vendor_pos add column if not exists status text not null default 'open';
alter table public.vendor_pos add constraint vendor_pos_status_check check (status in ('open','void'));
alter table public.job_parts add column if not exists vendor_po_id uuid references public.vendor_pos(id) on delete set null;
alter table public.job_vendor_lots alter column job_id drop not null;
alter table public.job_vendor_lots add column if not exists po_id uuid references public.vendor_pos(id) on delete set null;
update public.job_parts l set vendor_po_id = p.id
from public.vendor_pos p
where p.job_id = l.job_id and p.vendor_id = l.vendor_id and l.vendor_po_id is null;
create or replace function public.lot_share(lid uuid) returns numeric
language sql stable set search_path = public as $$
  with l as (select * from public.job_parts where id = lid),
       w as (select sum(quantity * coalesce(vendor_price,0)) as w, sum(quantity) as q
             from public.job_parts where vendor_lot_id = (select vendor_lot_id from l))
  select coalesce(
    (select lot.amount * case when w.w > 0 then (l.quantity * coalesce(l.vendor_price,0)) / w.w
                              else l.quantity::numeric / nullif(w.q, 0) end
     from l, w, public.job_vendor_lots lot where lot.id = l.vendor_lot_id), 0)
$$;
create or replace function public.job_totals_for(jid uuid) returns void
language plpgsql set search_path = public as $$
begin
  update public.jobs set
    customer_total = coalesce((select sum(case when price_type = 'lot' then coalesce(customer_price,0) else quantity * coalesce(customer_price,0) end)
                               from public.job_parts where job_id = jid), 0),
    vendor_total = coalesce((select sum(case when cost_type = 'group' then public.lot_share(id)
                                             when cost_type = 'lot' then coalesce(vendor_price,0)
                                             else quantity * coalesce(vendor_price,0) end)
                             from public.job_parts where job_id = jid), 0),
    updated_at = now()
  where id = jid;
end $$;
create or replace function public.lot_jobs_recalc(lot uuid) returns void
language plpgsql set search_path = public as $$
declare jid uuid;
begin
  if lot is null then return; end if;
  for jid in select distinct job_id from public.job_parts where vendor_lot_id = lot loop
    perform public.job_totals_for(jid);
  end loop;
end $$;
create or replace function public.recalc_job_totals() returns trigger
language plpgsql set search_path = public as $$
declare jid uuid;
begin
  if tg_table_name = 'job_parts' then
    for jid in select distinct x from unnest(array[
        case when tg_op <> 'INSERT' then old.job_id end,
        case when tg_op <> 'DELETE' then new.job_id end]) as x where x is not null
    loop perform public.job_totals_for(jid); end loop;
    if tg_op <> 'INSERT' then perform public.lot_jobs_recalc(old.vendor_lot_id); end if;
    if tg_op <> 'DELETE' then perform public.lot_jobs_recalc(new.vendor_lot_id); end if;
  else
    if tg_op <> 'INSERT' then perform public.lot_jobs_recalc(old.id); end if;
    if tg_op <> 'DELETE' then perform public.lot_jobs_recalc(new.id); end if;
  end if;
  return null;
end $$;
select public.job_totals_for(id) from public.jobs;
