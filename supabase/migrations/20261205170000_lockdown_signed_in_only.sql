-- LOCK-DOWN (Dec 5, 2026): only signed-in, turned-on accounts can read or change the data.
-- Replaces the old "Allow public ..." rules (anyone with the public key could do anything).
-- Rollback: see backup_20261205_golive._policies for the old rules.
do $$
declare t text; p record;
begin
  foreach t in array array['app_settings','board_days','board_entries','board_items','board_stages','customers','finishes',
                           'job_parts','job_vendor_lots','jobs','maintenance','materials','part_photos','parts','vendor_pos','vendors'] loop
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t and policyname like 'Allow public%' loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('drop policy if exists "signed in" on public.%I', t);
    execute format('create policy "signed in" on public.%I for all to authenticated using (public.my_role() is not null) with check (public.my_role() is not null)', t);
  end loop;
end $$;

-- Photos: uploads and deletes only when signed in. (Viewing stays by link for now: the app shows photos
-- by their public address; making the bucket fully private needs an app change, planned next.)
drop policy if exists "Allow public uploads" on storage.objects;
drop policy if exists "Allow public deletes" on storage.objects;
drop policy if exists "Allow public access" on storage.objects;  -- duplicate of "Allow public reads"
create policy "signed in uploads photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'part-photos' and public.my_role() is not null);
create policy "signed in deletes photos" on storage.objects for delete to authenticated
  using (bucket_id = 'part-photos' and public.my_role() is not null);
create policy "signed in updates photos" on storage.objects for update to authenticated
  using (bucket_id = 'part-photos' and public.my_role() is not null);

-- The automatic "turn on RLS for new tables" helper should not be callable from the app
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- Old unused helper; and my_role only for signed-in users (setup_state stays open: the sign-in screen needs it)
revoke execute on function public.setup_needed() from public, anon, authenticated;
revoke execute on function public.my_role() from public, anon;
grant execute on function public.my_role() to authenticated;
