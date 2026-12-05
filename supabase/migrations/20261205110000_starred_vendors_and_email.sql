-- Starred vendors: only these get a calendar column (plus any vendor that has work there)
alter table public.vendors add column if not exists starred boolean not null default false;
update public.vendors set starred = true;

-- Email settings: test mode first (everything goes to the test address)
alter table public.app_settings add column if not exists email_live boolean not null default false;
alter table public.app_settings add column if not exists email_test_to text not null default 'lifinishing@gmail.com';
alter table public.app_settings add column if not exists email_po_message text;
alter table public.app_settings add column if not exists email_invoice_message text;

-- Every email the app sends (or holds, cancels, fails)
create table if not exists public.email_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  sent_by uuid,
  sent_by_name text,
  doc_type text not null check (doc_type in ('po','invoice')),
  doc_id uuid not null,
  doc_label text,
  company_kind text not null check (company_kind in ('vendor','customer')),
  company_id uuid not null,
  company_name text,
  to_addrs text[] not null default '{}',
  cc_addrs text[] not null default '{}',
  delivered_to text[] not null default '{}',
  subject text,
  test_mode boolean not null default true,
  status text not null default 'holding' check (status in ('holding','sending','sent','cancelled','failed')),
  send_after timestamptz,
  sent_at timestamptz,
  resend_id text,
  error text
);
create index if not exists email_log_doc on public.email_log (doc_type, doc_id);
alter table public.email_log enable row level security;
create policy "office reads email log" on public.email_log for select to authenticated using (public.my_role() = 'office');
alter publication supabase_realtime add table public.email_log;
