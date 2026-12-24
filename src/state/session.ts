import type { KeyRecord, RecoveryRecord } from '../security/crypto.ts';
import type { SyncStore } from '../sync/syncStore.ts';
import type { Remote, User } from '../sync/remote.ts';

/** Who is signed in, and the key while the app is unlocked. Nothing here is ever stored. */
export const session = {
  remote: null as Remote | null,
  store: null as SyncStore | null,
  user: null as User | null,
  /** The data key. Null means locked. */
  key: null as CryptoKey | null,
  /** The account's wrapped key; undefined until the server or this device has answered. */
  keyRecord: undefined as KeyRecord | null | undefined,
  /** The data key wrapped by the recovery key, if there is one. */
  recovery: null as RecoveryRecord | null,
};
export const userId = () => session.user?.uid ?? 'local';
/** The signed-in email and the name in it, which a password must not contain. */
export const emailParts = (email = session.user?.email ?? '') => (email ? [email, email.split('@')[0]!] : []);
