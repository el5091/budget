-- Budget tracker: sync table.
-- Paste this whole file into Supabase → SQL Editor → New query, then press Run.
-- Safe to run more than once.
--
-- Every row is one encrypted record (an expense, an account, ...). The app
-- encrypts before uploading, so "data" only ever holds scrambled ciphertext.

create table if not exists public.records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  coll       text        not null,               -- which list: exp, pay, acct, owed, rec, cfg, vault
  id         text        not null,               -- the record's id inside that list
  data       jsonb,                              -- {v, iv, ct}: encrypted, or null once deleted
  deleted    boolean     not null default false, -- deletions are kept as markers so other devices hear about them
  updated_at timestamptz not null default now(),
  primary key (user_id, coll, id)
);

create index if not exists records_user_updated on public.records (user_id, updated_at);

-- The server's clock decides the order of changes, so devices with wrong clocks can't confuse sync.
create or replace function public.records_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
  for each row execute function public.records_touch();

-- Signed-in users may use the table; the policy below limits them to their own rows.
grant select, insert, update, delete on public.records to authenticated;

-- Row Level Security: each signed-in user can only see and change their own rows.
alter table public.records enable row level security;

drop policy if exists "Own records only" on public.records;
create policy "Own records only" on public.records
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Nobody needs these, and row rules do not cover them.
revoke truncate, references, trigger on public.records from anon, authenticated;

-- Live updates between your devices.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'records'
  ) then
    alter publication supabase_realtime add table public.records;
  end if;
end $$;

-- Rows are really deleted only when an account is. Row rules do not cover such messages, so do not send them.
alter publication supabase_realtime set (publish = 'insert, update');

-- Limits, so that one account cannot fill up the database. Far above what a budget needs: a busy month is
-- about 100 records of half a kilobyte. Going over refuses the new change; what is stored stays as it is.
alter table public.records drop constraint if exists records_size;
alter table public.records add constraint records_size check (
  length(coll) <= 20 and length(id) <= 100 and (data is null or octet_length(data::text) <= 65536)
);

create or replace function public.records_limit() returns trigger
language plpgsql set search_path = '' as $$
declare
  used record;
begin
  if auth.uid() is null then
    return null; -- the SQL editor
  end if;
  -- deleted ones leave a small marker behind, which must not keep people from making room
  select count(*) filter (where not deleted) as items, count(*) as rows, coalesce(sum(pg_column_size(data)), 0) as bytes into used
    from public.records where user_id = auth.uid();
  if used.items > 50000 or used.rows > 200000 or used.bytes > 25 * 1024 * 1024 then
    raise exception 'storage_full';
  end if;
  return null;
end;
$$;

drop trigger if exists records_limit_insert on public.records;
create trigger records_limit_insert after insert on public.records
  for each statement execute function public.records_limit();
drop trigger if exists records_limit_update on public.records;
create trigger records_limit_update after update on public.records
  for each statement execute function public.records_limit();

-- Lets people delete their own account, and with it (on delete cascade) all their records. It takes nothing to
-- say whose, and works only within 10 minutes of typing the password, so an unattended device is not enough.
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null or not exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) as sign_in(how)
    where how ->> 'method' = 'password'
      and to_timestamp((how ->> 'timestamp')::double precision) > now() - interval '10 minutes'
  ) then
    raise exception 'sign_in_again';
  end if;
  delete from auth.users where id = me;
end;
$$;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
