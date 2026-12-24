import { withTimeout } from '../lib/async.ts';
import { readLocalJson, writeLocal } from '../lib/deviceStorage.ts';
import { $ } from '../lib/dom.ts';
import { COLLECTIONS } from '../model/validate.ts';
import type { KeyRecord, RecoveryRecord, Sealed } from '../security/crypto.ts';
import { KEY_RECORD, RECOVERY_RECORD } from '../security/keyStore.ts';
import { receiveSealed } from '../state/records.ts';
import { session } from '../state/session.ts';
import type { User } from '../sync/remote.ts';
import { createSupabaseRemote } from '../sync/supabaseRemote.ts';
import { openSyncStore } from '../sync/syncStore.ts';
import { drawChecklist } from '../ui/checklist.ts';
import { showLockScreen } from '../ui/lockScreen.ts';
import { drawRecovery } from '../ui/recovery.ts';
import { showSyncStatus } from '../ui/syncStatus.ts';
import { onKeyRecordChange } from './vault.ts';

export const LAST_USER = 'bt-last-user';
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
  const user = (await signedInUser()) ?? (navigator.onLine ? null : readLocalJson<User>(LAST_USER));
  return user ? openAccount(user) : showLockScreen('auth');
}

async function signedInUser() {
  try {
    return await withTimeout(session.remote!.session(), SESSION_TIMEOUT_MS);
  } catch {
    return null;
  }
}

export async function openAccount(user: User) {
  session.user = user;
  writeLocal(LAST_USER, JSON.stringify(user));
  $('#who').textContent = $('#me-em').textContent = user.email || '';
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
    if (JSON.stringify(data) !== JSON.stringify(session.recovery)) {
      session.recovery = data as RecoveryRecord | null;
      drawRecovery();
      drawChecklist();
    }
  });
  store.start();
  $('#store').textContent =
    'Everything is encrypted on this device with your passphrase before it syncs — your sync server only ever holds scrambled data. Works offline; changes upload when you are back online.';
}
