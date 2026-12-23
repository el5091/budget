/* Supabase: sign-in, plus one table of sealed records that only their owner can read or write (see supabase-setup.sql) */
export function createSupabaseRemote(cfg) {
  const sb = supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey || cfg.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'bt-auth' },
  });
  let uid = null;
  const fail = (e) => {
    throw new Error(e.message || String(e));
  };
  return {
    async session() {
      const { data, error } = await sb.auth.getSession();
      if (error) fail(error);
      const u = data.session && data.session.user;
      uid = u ? u.id : null;
      return u ? { uid: u.id, email: u.email } : null;
    },
    async signIn(email, password) {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) fail(error);
      uid = data.user.id;
      return { uid, email: data.user.email };
    },
    async signUp(email, password) {
      const { data, error } = await sb.auth.signUp({ email, password });
      if (error) fail(error);
      if (!data.session) return { confirm: true };
      uid = data.user.id;
      return { uid, email: data.user.email };
    },
    async signOut() {
      try {
        await sb.auth.signOut({ scope: 'local' });
      } catch (e) {}
    },
    async upsert(rows) {
      const { error } = await sb.from('records').upsert(
        rows.map((r) => ({ user_id: uid, coll: r.coll, id: r.id, data: r.data, deleted: r.deleted })),
        { onConflict: 'user_id,coll,id' },
      );
      if (error) fail(error);
    },
    async pull(since) {
      let q = sb
        .from('records')
        .select('coll,id,data,deleted,updated_at')
        .order('updated_at', { ascending: true })
        .limit(1000);
      if (since) q = q.gte('updated_at', since);
      const { data, error } = await q;
      if (error) fail(error);
      return data || [];
    },
    async prices(symbols) {
      const { data, error } = await sb.functions.invoke('prices', { body: { symbols } });
      if (!error) return data;
      const c = error.context,
        st = c && c.status;
      let m = '';
      try {
        m = (await c.json()).error;
      } catch (e) {}
      throw Object.assign(new Error('prices'), {
        code: st === 404 ? 'setup' : ['key', 'busy'].includes(m) ? m : st ? 'down' : 'net',
      });
    },
    subscribe(cb) {
      const ch = sb
        .channel('bt-records-' + uid)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'records', filter: `user_id=eq.${uid}` },
          () => cb(),
        )
        .subscribe();
      return () => sb.removeChannel(ch);
    },
  };
}
