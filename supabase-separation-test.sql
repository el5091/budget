-- Checks, inside your real database, that one account can never touch another's records.
-- Paste into Supabase → SQL Editor → New query, then press Run.
--
-- It makes two pretend users, lets one attack the other, and then ALWAYS undoes itself:
-- the result is reported as an "error" on purpose, because an error cancels everything
-- the script did. Nothing is saved, and your own records are not changed.
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  n int; total int; bad text := ''; passed int := 0;
begin
  select count(*) into total from public.records;
  insert into auth.users (id, email) values
    (a, 'separation-a-' || a || '@example.invalid'), (b, 'separation-b-' || b || '@example.invalid');

  -- user A saves a record
  perform set_config('request.jwt.claim.sub', a::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.records (user_id, coll, id, data) values (a, 'exp', 'test', '{"ct":"A"}');
  select count(*) into n from public.records;
  if n = 1 then passed := passed + 1; else bad := bad || format(E'\n- A should see only A''s 1 record, saw %s', n); end if;

  -- user B attacks
  perform set_config('request.jwt.claim.sub', b::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.records;
  if n = 0 then passed := passed + 1; else bad := bad || format(E'\n- B can READ %s records of other people', n); end if;
  update public.records set data = '{"ct":"B"}' where user_id = a;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; else bad := bad || E'\n- B can CHANGE A''s record'; end if;
  delete from public.records where user_id = a;
  get diagnostics n = row_count;
  if n = 0 then passed := passed + 1; else bad := bad || E'\n- B can DELETE A''s record'; end if;
  begin
    insert into public.records (user_id, coll, id) values (a, 'exp', 'planted');
    bad := bad || E'\n- B can ADD records to A''s account';
  exception when insufficient_privilege then passed := passed + 1; end;
  begin
    insert into public.records (user_id, coll, id, data) values (a, 'exp', 'test', '{"ct":"B"}')
      on conflict (user_id, coll, id) do update set data = excluded.data;
    bad := bad || E'\n- B can OVERWRITE A''s record';
  exception when insufficient_privilege then passed := passed + 1; end;
  insert into public.records (user_id, coll, id) values (b, 'exp', 'mine');
  begin
    update public.records set user_id = a where user_id = b;
    bad := bad || E'\n- B can MOVE a record into A''s account';
  exception when insufficient_privilege then passed := passed + 1; end;

  -- someone who is not signed in
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  begin
    select count(*) into n from public.records;
    if n = 0 then passed := passed + 1; else bad := bad || format(E'\n- Signed-out visitors can READ %s records', n); end if;
  exception when insufficient_privilege then passed := passed + 1; end;
  begin
    insert into public.records (user_id, coll, id) values (a, 'exp', 'anon');
    bad := bad || E'\n- Signed-out visitors can ADD records';
  exception when insufficient_privilege then passed := passed + 1; end;

  -- A's record is untouched, and no other public table is left open
  execute 'reset role';
  select count(*) into n from public.records where user_id = a and id = 'test' and data = '{"ct":"A"}' and not deleted;
  if n = 1 then passed := passed + 1; else bad := bad || E'\n- A''s record was altered'; end if;
  select count(*) into n from pg_tables where schemaname = 'public' and not rowsecurity;
  if n = 0 then passed := passed + 1; else bad := bad || format(E'\n- %s public table(s) have no row rules', n); end if;

  if bad = '' then
    raise exception 'ALL % CHECKS PASSED - accounts are kept apart. (% real records were present. Nothing was saved. This "error" is intentional.)', passed, total;
  else
    raise exception 'PROBLEM FOUND (nothing was saved): %', bad;
  end if;
end $$;
