/* What the page provides before the app starts: config.js, and the vendored Supabase library. */
import type { Remote } from './sync/remote.ts';

export interface AppConfig {
  supabaseUrl: string;
  supabaseKey: string;
  /** People join with an emailed invitation, not by signing up. */
  inviteOnly?: boolean;
  /** The server can email codes and delete accounts (README, step 9). Until then nothing offers them. */
  accountsReady?: boolean;
}

interface Reply<T> {
  data: T;
  error: { message?: string } | null;
}
interface AuthUser {
  id: string;
  email?: string;
}
type AuthReply = Promise<Reply<{ user: AuthUser | null; session: { user: AuthUser } | null }>>;
interface Query extends PromiseLike<Reply<unknown[] | null>> {
  order(column: string, options: { ascending: boolean }): Query;
  limit(count: number): Query;
  eq(column: string, value: string): Query;
  gte(column: string, value: string): Query;
}
interface Channel {
  on(event: string, filter: object, listener: () => void): Channel;
  subscribe(): Channel;
}
/** Only the parts of supabase-js the app uses. */
interface SupabaseClient {
  auth: {
    getSession(): AuthReply;
    refreshSession(): AuthReply;
    signInWithPassword(credentials: { email: string; password: string }): AuthReply;
    signUp(credentials: { email: string; password: string }): AuthReply;
    resetPasswordForEmail(email: string): Promise<Reply<unknown>>;
    verifyOtp(params: {
      email: string;
      token: string;
      type: 'recovery' | 'invite' | 'email_change';
    }): AuthReply;
    updateUser(changes: { password?: string; email?: string }): Promise<Reply<unknown>>;
    onAuthStateChange(listener: (event: string, session: { user: AuthUser } | null) => void): unknown;
    signOut(options: { scope: 'local' }): Promise<unknown>;
  };
  from(table: string): {
    upsert(rows: object[], options: { onConflict: string }): PromiseLike<Reply<unknown>>;
    select(columns: string): Query;
  };
  functions: {
    invoke(
      name: string,
      options: { body: object },
    ): Promise<{ data: unknown; error: { context?: Response } | null }>;
  };
  rpc(name: string): PromiseLike<Reply<unknown>>;
  channel(name: string): Channel;
  removeChannel(channel: Channel): void;
}

declare global {
  const supabase: { createClient(url: string, key: string, options: object): SupabaseClient };
  interface Window {
    BT_CONFIG?: Partial<AppConfig>;
    /** Another server to use instead of Supabase. */
    BT_REMOTE?: Remote;
  }
}
