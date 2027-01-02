/* The recovery key: a second way to the data key, for a forgotten passphrase. The server keeps the data key wrapped
   by it, which is as useless without the key as the one wrapped by the passphrase. */
import { isIsoDate } from '../lib/dates.ts';
import type { IsoDate } from '../model/types.ts';
import {
  importDataKey,
  newSalt,
  seal,
  unseal,
  unwrapWithSecret,
  wrapWithSecret,
} from '../security/crypto.ts';
import type { RecoveryRecord, Sealed } from '../security/crypto.ts';
import { RECOVERY_RECORD, saveRecoveryRecord, wipeDeviceKeys } from '../security/keyStore.ts';
import { newRecoveryKey, recoveryKeyProblem, secretOfKey, tidyKey } from '../security/recoveryKey.ts';
import { clock } from '../state/clock.ts';
import { session } from '../state/session.ts';
import { removeDeviceUnlock } from './deviceUnlock.ts';
import { openWith, opens, setPassphrase } from './vault.ts';

const LABEL = 'dek-recovery';
const MADE_LABEL = 'recovery-made';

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
  const made = await seal({ at: clock.today }, MADE_LABEL, opened.key);
  return {
    key,
    async turnOn() {
      const { key: openKey, keyRecord } = session;
      const isSameBudget = !!openKey && !!keyRecord && (await opens(keyRecord, opened.key));
      if (!isSameBudget || session.key !== openKey) {
        return false; // locked, or everything erased and started over, since it was made
      }
      saveRecoveryRecord({ v: 1, salt, wk, made });
      return true;
    },
  };
}

const isSealed = (value: unknown) => {
  const { iv, ct } = (value ?? {}) as Partial<Sealed>;
  return typeof iv === 'string' && typeof ct === 'string';
};
/** The record as the server sent it, or null if it is not one. */
export function readRecoveryRecord(value: unknown): RecoveryRecord | null {
  const record = (value ?? {}) as RecoveryRecord;
  const isValid =
    record.v === 1 && typeof record.salt === 'string' && isSealed(record.wk) && isSealed(record.made);
  return isValid ? record : null;
}

const madeOn = async (record: RecoveryRecord, key: CryptoKey): Promise<IsoDate | null> => {
  try {
    const { at } = (await unseal(record.made, MADE_LABEL, key)) as { at: unknown };
    return isIsoDate(at) ? at : null;
  } catch {
    return null; // left over from a budget that was erased, or damaged
  }
};
let checked: { record: RecoveryRecord | null; key: CryptoKey | null; made: IsoDate | null } = {
  record: null,
  key: null,
  made: null,
};
const isChecked = () => checked.record === session.recovery && checked.key === session.key;
/** False for a moment after opening: until then, no key may just mean it was not looked at yet. */
export const isRecoveryKeyKnown = isChecked;
/** The day the recovery key was made, or null without one that opens this budget. */
export const recoveryKeyDate = () => (isChecked() ? checked.made : null);
/** Tries the record on the open budget. Returns false when that was already done. */
export async function checkRecoveryKey() {
  if (isChecked()) {
    return false;
  }
  const { recovery: record, key } = session;
  const made = record && key ? await madeOn(record, key) : null;
  checked = { record, key, made };
  return isChecked();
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
    return (await madeOn(record, key)) ? { dataKey, key } : null;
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
  if (session.keyRecord && !(await opens(session.keyRecord, opened.key))) {
    return false;
  }
  removeDeviceUnlock();
  await wipeDeviceKeys();
  await setPassphrase(passphrase, opened, remember);
  return true;
}
