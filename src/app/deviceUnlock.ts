/* Unlocking with the device itself. This device keeps a second wrapped copy of the data key that only its
   passkey opens. The copy never leaves the device and stops working when the passphrase changes elsewhere. */
import { importDataKey, keyIdOf, unwrapWithSecret, verifyKey, wrapWithSecret } from '../security/crypto.ts';
import type { Bytes } from '../security/crypto.ts';
import {
  keepDeviceUnlock,
  readDeviceUnlock,
  removeDeviceUnlock as removeSaved,
} from '../security/keyStore.ts';
import { askPasskey, createPasskey, forgetPasskey } from '../security/passkey.ts';
import type { Passkey } from '../security/passkey.ts';
import { session, userId } from '../state/session.ts';
import { openWith, rememberAndUnlock } from './vault.ts';

const label = () => `dek-device/${userId()}`;
const isSetUpFor = (kid: string | null | undefined) => !!kid && readDeviceUnlock()?.kid === kid;
export const isDeviceUnlockOn = () => isSetUpFor(keyIdOf(session.keyRecord));

export function removeDeviceUnlock() {
  const saved = readDeviceUnlock();
  if (saved) {
    removeSaved();
    void forgetPasskey(saved.id);
  }
}

/** Returns false if the passkey did not open it. Throws if the person cancels. */
export async function unlockWithDevice(remember: boolean) {
  const saved = readDeviceUnlock();
  const secret = saved && (await askPasskey(saved));
  // the passphrase may have been changed elsewhere, or the person signed out, while the device was asking
  const isStillWanted = () => !session.key && isDeviceUnlockOn();
  if (!secret || !isStillWanted()) {
    return false;
  }
  try {
    const key = await importDataKey(await unwrapWithSecret(secret, saved, label()));
    await verifyKey(session.keyRecord!, key);
    if (!isStillWanted()) {
      return false;
    }
    await rememberAndUnlock(key, remember);
    return true;
  } catch {
    return false;
  }
}

/** Turning it on takes the passphrase, then one or two taps the browser insists on. */
export interface DeviceSetup {
  /** 'again' when one more tap is needed; 'unable' when this device cannot do it. */
  next(): Promise<'done' | 'again' | 'unable'>;
  /** Takes back the device's question and keeps nothing. */
  cancel(): void;
}
/** Null if the passphrase is wrong. */
export async function startDeviceSetup(passphrase: string): Promise<DeviceSetup | null> {
  const record = session.keyRecord!;
  const opened = await openWith(passphrase, record);
  if (!opened) {
    return null;
  }
  const kid = keyIdOf(record)!;
  let passkey: Passkey | null = null;
  const cancelled = new AbortController();
  const finish = async (secret: Bytes) => {
    const { id, salt } = passkey!;
    const wk = await wrapWithSecret(secret, opened.dataKey, salt, label());
    // nothing may wait between this check and saving
    if (cancelled.signal.aborted || !session.key || keyIdOf(session.keyRecord) !== kid) {
      void forgetPasskey(id);
      return 'unable' as const;
    }
    removeDeviceUnlock();
    keepDeviceUnlock({ id, salt, kid, wk });
    return isDeviceUnlockOn() ? ('done' as const) : ('unable' as const);
  };
  return {
    cancel: () => cancelled.abort(),
    async next() {
      if (!passkey) {
        const created = await createPasskey(cancelled.signal);
        if (!created) {
          return 'unable';
        }
        passkey = created;
        return created.secret ? finish(created.secret) : 'again';
      }
      const secret = await askPasskey(passkey, cancelled.signal);
      return secret ? finish(secret) : 'unable';
    },
  };
}
