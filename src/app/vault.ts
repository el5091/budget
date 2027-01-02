/* Locking and unlocking: who holds the data key, and when it is dropped. */
import { newId } from '../lib/numbers.ts';
import { isIdleTooLong, recordActivity } from '../security/autoLock.ts';
import {
  importDataKey,
  keyIdOf,
  newDataKey,
  sealCheck,
  unwrapDataKey,
  verifyKey,
  wrapDataKey,
} from '../security/crypto.ts';
import type { Bytes, KeyRecord } from '../security/crypto.ts';
import {
  KEY_RECORD,
  RECOVERY_RECORD,
  keepDeviceUnlock,
  keepKeyRecordCopy,
  readDeviceKey,
  readDeviceUnlock,
  readKeyRecordCopy,
  removeKeyRecordCopy,
  saveDeviceKey,
  saveKeyRecord,
  wipeDeviceKeys,
} from '../security/keyStore.ts';
import { clearRecords, deleteAllSealed, hasSealedRecords, openAllCollections } from '../state/records.ts';
import { session, userId } from '../state/session.ts';
import { applyQuickLook, forgetLookCopy } from './look.ts';
import { isDeviceUnlockOn, removeDeviceUnlock } from './deviceUnlock.ts';
import { hideLockScreen, showLockScreen } from '../ui/lockScreen.ts';

/** This device's copy of the key record, used while the server's is missing. */
let repairCopy: KeyRecord | null = null;
interface OpenedKey {
  dataKey: Bytes;
  key: CryptoKey;
}
let unlockedKeyId: string | null | undefined;

function storeKeyRecord(record: KeyRecord) {
  unlockedKeyId = keyIdOf(record);
  saveKeyRecord(record);
}

/** Shows the right question. With no key record, a brand-new account may pick a passphrase; but if encrypted
    entries exist, a new one would make them unreadable for good. */
export function askForPassphrase(message?: string) {
  repairCopy = null;
  if (session.keyRecord) {
    return showLockScreen('unlock', message);
  }
  if (!hasSealedRecords()) {
    removeKeyRecordCopy();
    return showLockScreen('create', message);
  }
  repairCopy = readKeyRecordCopy();
  if (repairCopy) {
    showLockScreen(
      'unlock',
      'Your key record is missing from the sync server, but this device kept a copy. Enter your passphrase to repair it.',
    );
  } else {
    showLockScreen(
      'lost',
      'Your key record is missing from the sync server, so your entries can’t be opened here. They are still stored. Open the app on a device you already use and enter your passphrase there to repair it. If you have no such device, start over below and restore a backup.',
    );
  }
}

/** The account's key record arrived or changed. */
export async function onKeyRecordChange() {
  const record = session.keyRecord;
  if (session.key) {
    if (record && keyIdOf(record) === unlockedKeyId && (await opens(record, session.key))) {
      return;
    }
    if (record) {
      removeKeyRecordCopy();
      if (!isDeviceUnlockOn()) {
        removeDeviceUnlock(); // still on when the new passphrase was set in another tab here
      }
    }
    return lock(record ? 'Your passphrase was changed on another device. Enter the new one.' : undefined);
  }
  if (record) {
    const remembered = await readDeviceKey();
    if (remembered && !isIdleTooLong() && (await opens(record, remembered))) {
      return finishUnlock(remembered);
    }
    void wipeDeviceKeys();
    if (!isDeviceUnlockOn()) {
      removeDeviceUnlock();
    }
  }
  askForPassphrase();
}
export const opens = (record: KeyRecord, key: CryptoKey) =>
  verifyKey(record, key).then(
    () => true,
    () => false,
  );

function finishUnlock(key: CryptoKey) {
  session.key = key;
  unlockedKeyId = keyIdOf(session.keyRecord);
  if (session.keyRecord) {
    keepKeyRecordCopy(session.keyRecord);
  }
  recordActivity({ now: true });
  hideLockScreen();
  void openAllCollections();
}

export function lock(message?: string) {
  session.key = null;
  void wipeDeviceKeys();
  clearRecords();
  askForPassphrase(message);
}
/** Locks if the app sat unused past the limit. */
export function lockIfIdle() {
  const expired = !!session.key && isIdleTooLong();
  if (expired) {
    lock('Locked after a while without use.');
  }
  return expired;
}

export async function createVault(passphrase: string, remember: boolean) {
  if (session.recovery) {
    // an older version of the app erased the budget it was for, but not this
    session.store?.remove(RECOVERY_RECORD.collection, [RECOVERY_RECORD.id]);
    session.recovery = null;
  }
  const dataKey = newDataKey();
  await setPassphrase(passphrase, { dataKey, key: await importDataKey(dataKey) }, remember);
}
/** A passphrase for a data key at hand: a new one, or one opened with the recovery key. */
export async function setPassphrase(passphrase: string, { dataKey, key }: OpenedKey, remember: boolean) {
  storeKeyRecord(await wrapDataKey(passphrase, dataKey, { kid: newId(), check: await sealCheck(key) }));
  await rememberAndUnlock(key, remember);
}

/** Returns false if the passphrase is wrong. */
export async function unlock(passphrase: string, remember: boolean) {
  const record = session.keyRecord ?? repairCopy!;
  const opened = await openWith(passphrase, record);
  if (!opened) {
    return false;
  }
  if (record.v !== 2) {
    storeKeyRecord(await wrapDataKey(passphrase, opened.dataKey, { kid: newId(), check: record.check }));
  } else if (!session.keyRecord) {
    storeKeyRecord(record);
  }
  await rememberAndUnlock(opened.key, remember);
  return true;
}

export async function rememberAndUnlock(key: CryptoKey, remember: boolean) {
  if (remember) {
    await saveDeviceKey(key);
  }
  finishUnlock(key);
}

/** The data key behind a key record, or null if the passphrase does not open it. */
export async function openWith(passphrase: string, record: KeyRecord) {
  try {
    const dataKey = await unwrapDataKey(passphrase, record);
    const key = await importDataKey(dataKey);
    await verifyKey(record, key);
    return { dataKey, key };
  } catch {
    return null;
  }
}

/** Returns false if the current passphrase is wrong. */
export async function changePassphrase(current: string, next: string) {
  const record = session.keyRecord!;
  const opened = await openWith(current, record);
  if (!opened) {
    return false;
  }
  const wasRemembered = !!(await readDeviceKey());
  // a new key id makes every other device ask again
  const deviceUnlock = isDeviceUnlockOn() ? readDeviceUnlock() : null;
  const kid = newId();
  storeKeyRecord(await wrapDataKey(next, opened.dataKey, { kid, check: record.check }));
  if (deviceUnlock) {
    keepDeviceUnlock({ ...deviceUnlock, kid });
  }
  await wipeDeviceKeys();
  if (wasRemembered && session.key) {
    await saveDeviceKey(session.key);
  }
  return true;
}

export function eraseEverything() {
  deleteAllSealed();
  session.store?.remove(KEY_RECORD.collection, [KEY_RECORD.id, RECOVERY_RECORD.id]);
  session.keyRecord = session.recovery = null;
  repairCopy = null;
  removeKeyRecordCopy();
  removeDeviceUnlock();
  forgetLookCopy(userId());
  applyQuickLook({});
  showLockScreen('create');
}
