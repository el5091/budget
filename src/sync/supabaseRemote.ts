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
  let uid: string | null = null;
  let onSignedOut = () => {};
  client.auth.onAuthStateChange((event, session) => {
    if (session) {
      uid = session.user.id;
    } else if (event === 'SIGNED_OUT' && uid) {
      uid = null;
      onSignedOut();
    }
  });

  const check = (error: { message?: string } | null) => {
    if (error) {
      throw new Error(error.message || String(error));
    }
  };
  function signedIn(user: { id: string; email?: string }): User {
    uid = user.id;
    return { uid: user.id, email: user.email };
  }

  return {
    async session() {
      const { data, error } = await client.auth.getSession();
      check(error);
      return data.session ? signedIn(data.session.user) : null;
    },
    async signIn(email, password) {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      check(error);
      return signedIn(data.user!);
    },
    async signUp(email, password) {
      const { data, error } = await client.auth.signUp({ email, password });
      check(error);
      return data.session ? signedIn(data.user!) : { confirm: true };
    },
    async signOut() {
      uid = null; // on purpose, so nobody needs to be told
      try {
        await client.auth.signOut({ scope: 'local' });
      } catch {
        // told below
      }
      removeLocal(SESSION); // offline, or with the account gone, the library would keep it
    },
    onSignedOut(listener) {
      onSignedOut = listener;
    },
    async sendResetCode(email) {
      const { error } = await client.auth.resetPasswordForEmail(email);
      check(error);
    },
    async useCode(email, token, purpose) {
      const type = purpose === 'reset' ? 'recovery' : 'invite';
      const { data, error } = await client.auth.verifyOtp({ email, token, type });
      check(error);
      return signedIn(data.user!);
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
      return data.session ? signedIn(data.session.user) : null;
    },
    async deleteAccount() {
      const { error } = await client.rpc('delete_account');
      check(error);
    },
    async upsert(rows) {
      const owned = rows.map(({ coll, id, data, deleted }) => ({ user_id: uid, coll, id, data, deleted }));
      const { error } = await client.from('records').upsert(owned, { onConflict: 'user_id,coll,id' });
      check(error);
    },
    async pull(since) {
      let query = client
        .from('records')
        .select('coll,id,data,deleted,updated_at')
        .order('updated_at', { ascending: true })
        .limit(PAGE_SIZE);
      if (since) {
        query = query.gte('updated_at', since);
      }
      const { data, error } = await query;
      check(error);
      return (data ?? []) as StoredRow[];
    },
    async prices(symbols) {
      const { data, error } = await client.functions.invoke('prices', { body: { symbols } });
      if (!error) {
        return data as { q: Quotes };
      }
      throw Object.assign(new Error('prices'), { code: await priceErrorCode(error.context) });
    },
    subscribe(onChange) {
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
    if (error === 'key' || error === 'busy') {
      return error;
    }
  } catch {
    // no readable reply
  }
  return response?.status ? 'down' : 'net';
}
