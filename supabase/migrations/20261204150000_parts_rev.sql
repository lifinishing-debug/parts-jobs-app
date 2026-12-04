-- Rev # on a part (same part, just its revision letter/number)
alter table public.parts add column if not exists rev text;
