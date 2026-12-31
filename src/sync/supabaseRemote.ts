/* Supabase: sign-in, plus one table of sealed rows that only their owner can read or write
   (see supabase-setup.sql). */
import { removeLocal } from '../lib/deviceStorage.ts';
import { PAGE_SIZE } from './remote.ts';
import type { PriceError, Remote, StoredRow, User } from './remote.ts';
import type { AppConfig } from '../globals.ts';
import type { Quotes } from '../model/types.ts';

export function createSupabaseRemote({ supabaseUrl, supabaseKey }: AppConfig): Remote {
  const SESSION = 'bt-auth';
  const client = supabase.createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      storageKey: SESSION,
      detectSessionInUrl: false, // or a link could sign someone in to an account that is not theirs
    },
  });
  let onSession: (user: User | null) => void = () => {};
  client.auth.onAuthStateChange((event, session) => {
    if (session || event === 'SIGNED_OUT') {
      onSession(session && userFrom(session.user));
    }
  });

  const check = (error: { message?: string; name?: string } | null) => {
    if (error?.name === 'AuthRetryableFetchError') {
      throw new Error('network');
    }
    if (error) {
      throw new Error(error.message || String(error));
    }
  };
  const userFrom = (user: { id: string; email?: string }): User => ({ uid: user.id, email: user.email });
  async function askPrices<T>(body: object) {
    const { data, error } = await client.functions.invoke('prices', { body });
    if (!error) {
      return data as T;
    }
    throw Object.assign(new Error('prices'), { code: await priceErrorCode(error.context) });
  }
  /** Another tab can sign someone else in at any time. This budget's entries must never go to them. */
  async function mustBe(uid: string) {
    const { data, error } = await client.auth.getSession();
    check(error);
    const user = data.session && userFrom(data.session.user);
    if (user?.uid !== uid) {
      onSession(user);
      throw new Error('Signed out');
    }
  }

  return {
    async session() {
      const { data, error } = await client.auth.getSession();
      check(error);
      return data.session ? userFrom(data.session.user) : null;
    },
    async signIn(email, password) {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      check(error);
      return userFrom(data.user!);
    },
    async signUp(email, password) {
      const { data, error } = await client.auth.signUp({ email, password });
      check(error);
      return data.session ? userFrom(data.user!) : { confirm: true };
    },
    async signOut() {
      try {
        await client.auth.signOut({ scope: 'local' });
      } catch {
        // told below
      }
      removeLocal(SESSION); // offline, or with the account gone, the library would keep it
    },
    onSession(listener) {
      onSession = listener;
    },
    async currentUser() {
      const { data, error } = await client.auth.refreshSession();
      check(error);
      return userFrom(data.user!);
    },
    async sendResetCode(email) {
      const { error } = await client.auth.resetPasswordForEmail(email);
      check(error);
    },
    async useCode(email, token, purpose) {
      const type = purpose === 'reset' ? 'recovery' : 'invite';
      const { data, error } = await client.auth.verifyOtp({ email, token, type });
      check(error);
      return userFrom(data.user!);
    },
    async setPassword(password) {
      const { error } = await client.auth.updateUser({ password });
      check(error);
    },
    async requestEmailChange(email) {
      const { error } = await client.auth.updateUser({ email });
      check(error);
    },
    async confirmEmailChange(email, token) {
      const { data, error } = await client.auth.verifyOtp({ email, token, type: 'email_change' });
      check(error);
      return data.session ? userFrom(data.session.user) : null;
    },
    async deleteAccount() {
      const { error } = await client.rpc('delete_account');
      check(error);
    },
    async upsert(uid, rows) {
      await mustBe(uid);
      const owned = rows.map(({ coll, id, data, deleted }) => ({ user_id: uid, coll, id, data, deleted }));
      const { error } = await client.from('records').upsert(owned, { onConflict: 'user_id,coll,id' });
      check(error);
    },
    async pull(uid, since) {
      await mustBe(uid);
      let query = client
        .from('records')
        .select('coll,id,data,deleted,updated_at')
        .eq('user_id', uid)
        .order('updated_at', { ascending: true })
        .limit(PAGE_SIZE);
      if (since) {
        query = query.gte('updated_at', since);
      }
      const { data, error } = await query;
      check(error);
      return (data ?? []) as StoredRow[];
    },
    prices: (symbols) => askPrices<{ q: Quotes }>({ symbols }),
    findStocks: (text) => askPrices<{ found: unknown }>({ search: text }),
    history: (symbol, span) => askPrices<{ points: unknown }>({ history: symbol, span }),
    news: (symbol) => askPrices<{ news: unknown }>({ news: symbol }),
    about: (symbol) => askPrices<{ about: unknown }>({ about: symbol }),
    subscribe(uid, onChange) {
      const changes = { event: '*', schema: 'public', table: 'records', filter: `user_id=eq.${uid}` };
      const channel = client
        .channel(`bt-records-${uid}`)
        .on('postgres_changes', changes, () => onChange())
        .subscribe();
      return () => client.removeChannel(channel);
    },
  };
}

async function priceErrorCode(response: Response | undefined): Promise<PriceError> {
  if (response?.status === 404) {
    return 'setup';
  }
  try {
    const { error } = (await response!.json()) as { error?: string };
    if (error === 'key' || error === 'busy' || error === 'history') {
      return error;
    }
    if (error === 'symbols') {
      return 'old';
    }
  } catch {
    // no readable reply
  }
  return response?.status ? 'down' : 'net';
}
