-- Paperwork redesign: material on parts, payment terms per customer, invoice number on jobs,
-- owner's signature (image as data URL) + name/title for the certificate.
alter table public.parts add column if not exists material text;
alter table public.customers add column if not exists terms_days integer not null default 30;
alter table public.jobs add column if not exists invoice_number text;
alter table public.app_settings add column if not exists signature text;
alter table public.app_settings add column if not exists signer_name text;
alter table public.app_settings add column if not exists signer_title text;
update public.customers set terms_days = 60 where name ilike 'york%';
