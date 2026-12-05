-- Which documents were attached to each email (invoice, packing, cert, po)
alter table public.email_log add column if not exists docs text[];
