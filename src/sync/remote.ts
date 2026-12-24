import type { KeyRecord, RecoveryRecord, Sealed } from '../security/crypto.ts';
import type { Quotes } from '../model/types.ts';

export interface User {
  uid: string;
  email?: string;
}
/** A row as the server sees it: which kind of entry, its id, and sealed data it cannot read. */
export interface SealedRow {
  coll: string;
  id: string;
  data: Sealed | KeyRecord | RecoveryRecord | null;
  deleted: boolean;
}
export interface StoredRow extends SealedRow {
  /** The server's clock. Empty until it has the row. */
  updated_at: string;
}
export type PriceError = 'setup' | 'key' | 'busy' | 'down' | 'net';

/** The most rows one `pull` returns. */
export const PAGE_SIZE = 1000;

/** Everything the app asks of a server. Tests and other servers only need to provide this. */
export interface Remote {
  session(): Promise<User | null>;
  signIn(email: string, password: string): Promise<User>;
  /** `confirm` means the person has to follow a link in an email first. */
  signUp(email: string, password: string): Promise<User | { confirm: true }>;
  signOut(): Promise<void>;
  upsert(rows: SealedRow[]): Promise<void>;
  /** Rows changed at or after `since`, oldest first. */
  pull(since: string): Promise<StoredRow[]>;
  prices?(symbols: string[]): Promise<{ q: Quotes }>;
  subscribe(onChange: () => void): () => void;
}
