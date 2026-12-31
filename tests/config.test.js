// Test-only remote with the same interface as the Supabase one.
window.BT_CONFIG = { accountsReady: true };
(function () {
  const API = '%API%';
  let s = null;
  let onSession = () => {};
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
      onSession(null);
    }
    if (!r.ok) throw new Error(j.error);
    return j;
  };
  const call = async (p, body) =>
    answer(await fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  addEventListener('storage', (e) => {
    if (e.key === 'mock-session') {
      s = JSON.parse(e.newValue || 'null');
      onSession(s);
    }
  });
  const mustBe = (uid) => {
    if (s?.uid !== uid) {
      onSession(s);
      throw new Error('Signed out');
    }
  };
  const coded = (p, body) =>
    call(p, body).catch((e) => {
      throw Object.assign(e, { code: e.message });
    });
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
    onSession(listener) {
      onSession = listener;
    },
    currentUser: async () => keep({ ...s, ...(await call('/me', mine())) }),
    sendResetCode: (email) => call('/recover', { email }),
    useCode: async (email, code, type) => keep(await call('/verify', { email, code, type })),
    setPassword: (pw) => call('/password', mine({ pw })),
    requestEmailChange: (to) => call('/email', mine({ to })),
    async confirmEmailChange(email, code) {
      const j = await call('/verify', { email, code, type: 'change' });
      return j.waiting ? null : keep(j);
    },
    deleteAccount: () => call('/delete', mine()),
    async upsert(uid, rows) {
      mustBe(uid);
      await call('/upsert', mine({ rows }));
    },
    async prices(symbols) {
      try {
        return await call('/prices', { symbols });
      } catch (e) {
        e.code = e.message;
        throw e;
      }
    },
    history: (symbol, span) => coded('/history', { symbol, span }),
    news: (symbol) => coded('/news', { symbol }),
    about: (symbol) => coded('/about', { symbol }),
    findStocks: (text) => call('/search', { text }),
    pull: async (uid, since) => mustBe(uid) || answer(await fetch(`${API}/pull?${new URLSearchParams({ uid: s.uid, sid: s.sid, since: since || '' })}`)),
    subscribe(uid, cb) {
      const t = setInterval(cb, 1500);
      return () => clearInterval(t);
    },
  };
})();
