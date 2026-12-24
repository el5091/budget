/* The recovery key: a second way to the data key, for a forgotten passphrase. The server keeps the data key wrapped
   by it, which is as useless without the key as the one wrapped by the passphrase. */
import {
  importDataKey,
  newSalt,
  sealCheck,
  unwrapWithSecret,
  verifyKey,
  wrapWithSecret,
} from '../security/crypto.ts';
import type { RecoveryRecord } from '../security/crypto.ts';
import { RECOVERY_RECORD, saveRecoveryRecord, wipeDeviceKeys } from '../security/keyStore.ts';
import { newRecoveryKey, recoveryKeyProblem, secretOfKey, tidyKey } from '../security/recoveryKey.ts';
import { clock } from '../state/clock.ts';
import { session } from '../state/session.ts';
import { removeDeviceUnlock } from './deviceUnlock.ts';
import { openWith, setPassphrase } from './vault.ts';

const LABEL = 'dek-recovery';

export interface NewRecoveryKey {
  key: string;
  /** Until this is called, any earlier key keeps working and this one does not. */
  turnOn(): Promise<boolean>;
}
/** Null if the passphrase is wrong. */
export async function makeRecoveryKey(passphrase: string): Promise<NewRecoveryKey | null> {
  const opened = await openWith(passphrase, session.keyRecord!);
  if (!opened) {
    return null;
  }
  const key = newRecoveryKey();
  const salt = newSalt();
  const wk = await wrapWithSecret(secretOfKey(key), opened.dataKey, salt, LABEL);
  const check = await sealCheck(opened.key);
  return {
    key,
    async turnOn() {
      // locked, or everything erased and started over, since it was made
      const { key: open, keyRecord } = session;
      if (
        !open ||
        !keyRecord ||
        !(await verifyKey(keyRecord, opened.key).then(
          () => session.key,
          () => null,
        ))
      ) {
        return false;
      }
      saveRecoveryRecord({ v: 1, salt, wk, check, at: clock.today });
      return true;
    },
  };
}
export function removeRecoveryKey() {
  session.recovery = null;
  session.store?.remove(RECOVERY_RECORD.collection, [RECOVERY_RECORD.id]);
}

/** The data key behind a recovery record, or null if this is not its key. */
export async function openWithRecoveryKey(typed: string, record: RecoveryRecord) {
  if (recoveryKeyProblem(typed)) {
    return null;
  }
  try {
    const dataKey = await unwrapWithSecret(secretOfKey(tidyKey(typed)), record, LABEL);
    const key = await importDataKey(dataKey);
    await verifyKey(record, key);
    return { dataKey, key };
  } catch {
    return null;
  }
}

/** Opens the budget and sets a new passphrase. Returns false if the key is not the right one. */
export async function recover(typed: string, passphrase: string, remember: boolean) {
  const record = session.recovery;
  const opened = record && (await openWithRecoveryKey(typed, record));
  if (!opened) {
    return false;
  }
  // a server mixing up two budgets must not get this one's new passphrase
  if (
    session.keyRecord &&
    !(await verifyKey(session.keyRecord, opened.key).then(
      () => true,
      () => false,
    ))
  ) {
    return false;
  }
  removeDeviceUnlock();
  await wipeDeviceKeys();
  await setPassphrase(passphrase, opened, remember);
  return true;
}
