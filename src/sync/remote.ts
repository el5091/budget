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
/** What an emailed code is for. */
export type CodePurpose = 'reset' | 'invite';
/** old: the function was deployed before it could do this. history: the key for past prices is missing. */
export type PriceError = 'setup' | 'key' | 'busy' | 'down' | 'net' | 'old' | 'history';
export type HistorySpan = 'day' | 'week' | 'years';

/** The most rows one `pull` returns. */
export const PAGE_SIZE = 1000;

/** Everything the app asks of a server. Tests and other servers only need to provide this. */
export interface Remote {
  session(): Promise<User | null>;
  signIn(email: string, password: string): Promise<User>;
  /** `confirm` means the person has to follow a link in an email first. */
  signUp(email: string, password: string): Promise<User | { confirm: true }>;
  signOut(): Promise<void>;
  /** Runs when the session changes, also from another tab: it ended, its email changed, or it is someone else's. */
  onSession(listener: (user: User | null) => void): void;
  /** Asks the server who this is now. Fails if the session or the account is gone. */
  currentUser(): Promise<User>;
  /** Emails a code. Says nothing about whether the address has an account. */
  sendResetCode(email: string): Promise<void>;
  /** Signs in with an emailed code, which works once. */
  useCode(email: string, code: string, purpose: CodePurpose): Promise<User>;
  /** Signs out every other device. */
  setPassword(password: string): Promise<void>;
  /** Emails one code to the new address and one to the old. */
  requestEmailChange(email: string): Promise<void>;
  /** The user with the new address once both codes are in; null after the first. */
  confirmEmailChange(address: string, code: string): Promise<User | null>;
  /** Removes the account and everything stored with it. The password must have been given just before. */
  deleteAccount(): Promise<void>;
  /** Refuses if someone else is signed in by now, as `pull` does. */
  upsert(uid: string, rows: SealedRow[]): Promise<void>;
  /** Rows changed at or after `since`, oldest first. */
  pull(uid: string, since: string): Promise<StoredRow[]>;
  prices?(symbols: string[]): Promise<{ q: Quotes }>;
  /** Stocks whose name or ticker fits. */
  findStocks?(text: string): Promise<{ found: unknown }>;
  /** Past prices, oldest first: [day or seconds, price]. */
  history?(symbol: string, span: HistorySpan): Promise<{ points: unknown }>;
  /** Headlines about a stock, or about everything for ''. */
  news?(symbol: string): Promise<{ news: unknown }>;
  about?(symbol: string): Promise<{ about: unknown }>;
  subscribe(uid: string, onChange: () => void): () => void;
}
