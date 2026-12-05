-- New account kind: 'driver' = driver page only ('field' stays = driver + photos pages)
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('office', 'field', 'driver'));
