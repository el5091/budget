import { withTimeout } from '../lib/async.ts';
import { readLocal, readLocalJson, removeLocal, writeLocal } from '../lib/deviceStorage.ts';
import { $ } from '../lib/dom.ts';
import { COLLECTIONS } from '../model/validate.ts';
import type { KeyRecord, Sealed } from '../security/crypto.ts';
import { KEY_RECORD, RECOVERY_RECORD } from '../security/keyStore.ts';
import { receiveSealed } from '../state/records.ts';
import { session } from '../state/session.ts';
import type { User } from '../sync/remote.ts';
import { createSupabaseRemote } from '../sync/supabaseRemote.ts';
import { openSyncStore } from '../sync/syncStore.ts';
import { showLockScreen } from '../ui/lockScreen.ts';
import { drawRecovery } from '../ui/recovery.ts';
import { resumePassword } from '../ui/signIn.ts';
import { showSyncStatus } from '../ui/syncStatus.ts';
import { LAST_USER, WAS_SIGNED_OUT, endSession, isLeaving } from './account.ts';
import { applyQuickLook, readLookCopy } from './look.ts';
import { readRecoveryRecord } from './recovery.ts';
import { onKeyRecordChange } from './vault.ts';

const SESSION_TIMEOUT_MS = 6000;

/** The server to use, or null if config.js still holds the example values. */
function connect() {
  const { supabaseUrl = '', supabaseKey = '' } = window.BT_CONFIG ?? {};
  if (window.BT_REMOTE) {
    return window.BT_REMOTE;
  }
  const isFilledIn = supabaseUrl && supabaseKey && !/YOUR-/.test(supabaseUrl + supabaseKey);
  return isFilledIn ? createSupabaseRemote({ supabaseUrl, supabaseKey }) : null;
}

export async function startApp() {
  if (self !== top) {
    return showLockScreen('wait', 'For your safety, open this app in its own tab.');
  }
  showLockScreen('wait');
  try {
    session.remote = connect();
  } catch {
    return showLockScreen('config', 'Could not start the sync library — check config.js.');
  }
  if (!session.remote) {
    return showLockScreen('config');
  }
  session.remote.onSession((user) => void onSessionChange(user));
  const last = readLocalJson<User>(LAST_USER);
  const wasSignedOut = () => !!readLocal(WAS_SIGNED_OUT);
  const user = await signedInUser();
  if (user && user !== 'unknown') {
    return resumePassword(user) ? showLockScreen('auth') : openAccount(user);
  }
  if (last && !wasSignedOut()) {
    if (user === 'unknown' || !navigator.onLine) {
      return openAccount(last); // the copy on this device works without a server
    }
    await endSession(last);
    session.user = null;
  }
  showLockScreen(
    'auth',
    last && wasSignedOut()
      ? 'You were signed out, usually because your password was changed. Sign in again to carry on.'
      : undefined,
  );
}

/** Who is signed in; 'unknown' if that could not be found out in time. */
async function signedInUser() {
  try {
    return await withTimeout(session.remote!.session(), SESSION_TIMEOUT_MS);
  } catch {
    return 'unknown';
  }
}

/** The session changed while a budget is open, here or in another tab. */
async function onSessionChange(user: User | null) {
  const open = session.user;
  if (!open || isLeaving()) {
    return;
  }
  if (user?.uid === open.uid) {
    if (user.email !== open.email) {
      setUser(user);
    }
    return;
  }
  if (!user && readLocal(LAST_USER)) {
    await endSession(open);
  }
  location.reload(); // someone else, or nobody: this budget must not stay open
}

/** Shows and remembers who is signed in. */
export function setUser(user: User) {
  session.user = user;
  writeLocal(LAST_USER, JSON.stringify(user));
  $('#who').textContent = $('#me-em').textContent = user.email || '';
}

export async function openAccount(user: User) {
  removeLocal(WAS_SIGNED_OUT);
  setUser(user);
  applyQuickLook(readLookCopy(user.uid));
  showLockScreen('wait', 'Opening your budget…');

  const store = await openSyncStore(session.remote!, user.uid, showSyncStatus);
  session.store = store;
  for (const collection of COLLECTIONS) {
    store.onCollection(
      collection,
      (rows) => void receiveSealed(collection, rows as { id: string; data: Sealed }[]),
    );
  }
  store.onRow(KEY_RECORD.collection, KEY_RECORD.id, (data, settled) => {
    if (!data && !settled) {
      if (!navigator.onLine) {
        showLockScreen('wait', 'You are offline. Connect once on this device to download your budget.');
      }
      return;
    }
    const record = data as KeyRecord | null;
    if (JSON.stringify(record) !== JSON.stringify(session.keyRecord)) {
      session.keyRecord = record;
      void onKeyRecordChange();
    }
  });
  store.onRow(RECOVERY_RECORD.collection, RECOVERY_RECORD.id, (data) => {
    const record = readRecoveryRecord(data);
    if (JSON.stringify(record) !== JSON.stringify(session.recovery)) {
      session.recovery = record;
      drawRecovery();
    }
  });
  store.start();
  $('#store').textContent =
    'Everything is encrypted on this device with your passphrase before it syncs — your sync server only ever holds scrambled data. Works offline; changes upload when you are back online.';
}
