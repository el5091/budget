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
