/* The account devices sync through: its password, its email, leaving, and deleting it. None of this touches the
   budget's encryption, which only the passphrase and the recovery key open. */
import { readLocalJson, removeLocal, writeLocal } from '../lib/deviceStorage.ts';
import { removeKeyRecordCopy, wipeDeviceKeys } from '../security/keyStore.ts';
import { session } from '../state/session.ts';
import type { User } from '../sync/remote.ts';
import { deleteLocalCopy } from '../sync/syncStore.ts';
import { removeDeviceUnlock } from './deviceUnlock.ts';
import { openWith } from './vault.ts';

export const LAST_USER = 'bt-last-user';
const EMAIL_CHANGE = 'bt-email-change';
/** Codes stop working after an hour. */
const CODE_LIFE_MS = 60 * 60_000;

/** Returns false if the password is wrong. Signing in again also makes the session a fresh one, which the server
    asks for before a password is changed or an account deleted. */
export async function confirmPassword(password: string) {
  try {
    await session.remote!.signIn(session.user!.email!, password);
    return true;
  } catch (e) {
    if (/invalid login/i.test((e as Error).message)) {
      return false;
    }
    throw e;
  }
}

/** The server sees the account password, so it must never be what opens the budget. */
export const isPassphrase = async (text: string) =>
  !!session.keyRecord && !!(await openWith(text, session.keyRecord));

/** Kept on the device, because a phone may close the app while the person reads the email. */
interface EmailChange {
  uid: string;
  to: string;
  at: number;
  /** The code sent to the old address was accepted. It works only once. */
  oldDone?: true;
}
export function pendingEmailChange() {
  const change = readLocalJson<EmailChange>(EMAIL_CHANGE);
  const isCurrent = change?.uid === session.user?.uid && Date.now() - (change?.at ?? 0) < CODE_LIFE_MS;
  return isCurrent ? change : null;
}
export const forgetEmailChange = () => removeLocal(EMAIL_CHANGE);
const keepEmailChange = (change: EmailChange) => writeLocal(EMAIL_CHANGE, JSON.stringify(change));

export async function requestEmailChange(to: string) {
  await session.remote!.requestEmailChange(to);
  keepEmailChange({ uid: session.user!.uid, to, at: Date.now() });
}
/** Returns the user with the new address. Throws if either code is wrong. */
export async function confirmEmailChange(change: EmailChange, oldCode: string, newCode: string) {
  const remote = session.remote!;
  let user: User | null = null;
  if (!change.oldDone) {
    user = await remote.confirmEmailChange(session.user!.email!, oldCode);
    keepEmailChange({ ...change, oldDone: true });
  }
  user ??= await remote.confirmEmailChange(change.to, newCode);
  if (!user) {
    throw new Error('The email was not changed');
  }
  forgetEmailChange();
  return user;
}

/** Leaves nothing of this account on the device. */
async function wipeDevice() {
  await wipeDeviceKeys();
  removeKeyRecordCopy();
  removeDeviceUnlock();
  forgetEmailChange();
  await session.store?.wipe();
}
export async function signOut() {
  await wipeDevice();
  await session.remote?.signOut();
  removeLocal(LAST_USER);
  location.reload();
}
export async function deleteAccount() {
  await session.remote!.deleteAccount();
  await signOut();
}

/** Whose budget is still here, although nobody is signed in. */
export const leftBehind = () => readLocalJson<User>(LAST_USER);
export async function removeLeftBehind(user: User) {
  session.user = user;
  await wipeDevice();
  await deleteLocalCopy(user.uid);
  session.user = null;
  removeLocal(LAST_USER);
}
