// Test-only remote with the same interface as the Supabase one.
(function () {
  const API = '%API%';
  let s = null;
  let onSignedOut = () => {};
  try {
    s = JSON.parse(localStorage.getItem('mock-session') || 'null');
  } catch (e) {}
  const keep = (session) => {
    s = session;
    localStorage.setItem('mock-session', JSON.stringify(s));
    return s;
  };
  const drop = () => {
    s = null;
    localStorage.removeItem('mock-session');
  };
  const answer = async (r) => {
    const j = await r.json();
    if (r.status === 401 && s) {
      drop();
      onSignedOut();
    }
    if (!r.ok) throw new Error(j.error);
    return j;
  };
  const call = async (p, body) =>
    answer(await fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  const mine = (more) => ({ uid: s.uid, sid: s.sid, how: s.how, ...more });
  window.BT_REMOTE = {
    async session() {
      return s;
    },
    signIn: async (email, pw) => keep(await call('/signin', { email, pw })),
    signUp: async (email, pw) => keep(await call('/signup', { email, pw })),
    async signOut() {
      drop();
    },
    onSignedOut(listener) {
      onSignedOut = listener;
    },
    sendResetCode: (email) => call('/recover', { email }),
    useCode: async (email, code, type) => keep(await call('/verify', { email, code, type })),
    setPassword: (pw) => call('/password', mine({ pw })),
    requestEmailChange: (to) => call('/email', mine({ to })),
    async confirmEmailChange(email, code) {
      const j = await call('/verify', { email, code, type: 'change' });
      return j.waiting ? null : keep(j);
    },
    deleteAccount: () => call('/delete', mine()),
    upsert: (rows) => call('/upsert', mine({ rows })),
    async prices(symbols) {
      try {
        return await call('/prices', { symbols });
      } catch (e) {
        e.code = e.message;
        throw e;
      }
    },
    pull: async (since) => answer(await fetch(`${API}/pull?${new URLSearchParams({ uid: s.uid, sid: s.sid, since: since || '' })}`)),
    subscribe(cb) {
      const t = setInterval(cb, 1500);
      return () => clearInterval(t);
    },
  };
})();
