/* The account devices sync through: its password, its email, leaving, and deleting it. None of this touches the
   budget's encryption, which only the passphrase and the recovery key open. */
import { isNoAnswer } from '../lib/async.ts';
import { readLocalJson, removeLocal, writeLocal } from '../lib/deviceStorage.ts';
import { forgetAutoLock } from '../security/autoLock.ts';
import { removeKeyRecordCopy, wipeDeviceKeys } from '../security/keyStore.ts';
import { session, userId } from '../state/session.ts';
import type { User } from '../sync/remote.ts';
import { deleteLocalCopy } from '../sync/syncStore.ts';
import { removeDeviceUnlock } from './deviceUnlock.ts';
import { forgetDeviceSettings } from './deviceSettings.ts';
import { forgetLookCopy } from './look.ts';
import { openWith } from './vault.ts';

export const LAST_USER = 'bt-last-user';
export const WAS_SIGNED_OUT = 'bt-signed-out';
const EMAIL_CHANGE = 'bt-email-change';
/** Codes stop working after an hour. */
const CODE_LIFE_MS = 60 * 60_000;

const isSame = (a = '', b = '') => a.toLowerCase() === b.toLowerCase();

/** Returns false if the password is wrong. Signing in again also makes the session a fresh one, which the server
    asks for before a password is changed or an account deleted. */
export async function confirmPassword(password: string) {
  const remote = session.remote!;
  const isRight = (email: string) =>
    remote.signIn(email, password).then(
      () => true,
      (e: Error) => {
        if (/invalid login/i.test(e.message)) {
          return false;
        }
        throw e;
      },
    );
  const email = session.user!.email!;
  if (await isRight(email)) {
    return true;
  }
  const now = await remote.currentUser(); // the email may have been changed on another device
  return !isSame(now.email, email) && isRight(now.email!);
}

/** The server sees the account password, so it must never be what opens the budget. */
export const isPassphrase = async (text: string) =>
  !!session.keyRecord && !!(await openWith(text, session.keyRecord));

/** Kept on the device, because a phone may close the app while the person reads the email. */
interface EmailChange {
  uid: string;
  from: string;
  to: string;
  at: number;
  /** Codes already accepted. Each works only once. */
  newDone?: true;
  oldDone?: true;
  /** An answer got lost, so a code may have been used up. */
  unsure?: true;
}
export function pendingEmailChange() {
  const change = readLocalJson<EmailChange>(EMAIL_CHANGE);
  const isCurrent = change?.uid === session.user?.uid && Date.now() - (change?.at ?? 0) < CODE_LIFE_MS;
  return isCurrent ? change : null;
}
export const forgetEmailChange = () => removeLocal(EMAIL_CHANGE);

export async function requestEmailChange(to: string) {
  const { uid, email = '' } = session.user!;
  await session.remote!.requestEmailChange(to);
  const change: EmailChange = { uid, from: email, to, at: Date.now() };
  writeLocal(EMAIL_CHANGE, JSON.stringify(change));
}
/** Returns the user with the new address. Throws if a code is wrong. The new address goes first: a server that
    asks for only one code must not take a mistyped one. */
export async function confirmEmailChange(oldCode: string, newCode: string): Promise<User> {
  const remote = session.remote!;
  const change = pendingEmailChange()!;
  const keep = (news: Partial<EmailChange>) =>
    writeLocal(EMAIL_CHANGE, JSON.stringify(Object.assign(change, news)));
  if (change.unsure) {
    const now = await remote.currentUser();
    if (isSame(now.email, change.to)) {
      forgetEmailChange();
      return now;
    }
  }
  let problem: unknown;
  for (const [address, code, done] of [
    [change.to, newCode, 'newDone'],
    [change.from, oldCode, 'oldDone'],
  ] as const) {
    if (change[done]) {
      continue;
    }
    try {
      const user = await remote.confirmEmailChange(address, code);
      if (user) {
        forgetEmailChange();
        return user;
      }
      keep({ [done]: true });
    } catch (e) {
      if (isNoAnswer(e)) {
        keep({ unsure: true });
        throw e;
      }
      if (!change.unsure) {
        throw e;
      }
      problem = e; // or it was accepted before the answer got lost: the other code will tell
    }
  }
  throw problem ?? new Error('The email was not changed');
}

let leaving = false;
/** True while this device signs out by itself, so the ended session is no surprise. */
export const isLeaving = () => leaving;
/** Leaves nothing of this account on the device. */
async function wipeDevice() {
  await wipeDeviceKeys();
  removeKeyRecordCopy();
  removeDeviceUnlock();
  forgetEmailChange();
  forgetAutoLock();
  forgetDeviceSettings();
  forgetLookCopy(userId());
  removeLocal(WAS_SIGNED_OUT);
  await session.store?.wipe();
}
export async function signOut() {
  leaving = true;
  await wipeDevice();
  removeLocal(LAST_USER);
  await session.remote?.signOut();
  location.reload();
}
let mayBeDeleted = false;
export async function deleteAccount() {
  leaving = true;
  try {
    await session.remote!.deleteAccount();
  } catch (e) {
    mayBeDeleted = true; // the answer may have been lost on the way back
    if (await finishDeleting()) {
      return;
    }
    throw e;
  }
  await signOut();
}
/** After a failed deletion: if the server no longer knows this account, it was deleted after all. */
export async function finishDeleting() {
  if (!mayBeDeleted) {
    return false;
  }
  leaving = true;
  try {
    await session.remote!.currentUser();
    mayBeDeleted = false;
  } catch (e) {
    if (!isNoAnswer(e)) {
      await signOut();
      return true;
    }
  }
  leaving = false;
  return false;
}

/** The server ended the session, usually because the password was changed: whoever has this device now must sign
    in and type the passphrase. The encrypted copy stays, with whatever was not sent yet. */
export async function endSession(user: User) {
  session.user = user;
  writeLocal(WAS_SIGNED_OUT, 1);
  forgetLookCopy(user.uid);
  await wipeDeviceKeys();
}

/** Whose budget is still here, although nobody is signed in. */
export const leftBehind = () => readLocalJson<User>(LAST_USER);
export async function removeLeftBehind(user: User) {
  session.user = user;
  await wipeDevice();
  await deleteLocalCopy(user.uid);
  session.user = null;
  removeLocal(LAST_USER);
  await session.remote!.signOut();
}
