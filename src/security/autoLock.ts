/* Auto-lock: the last time the app was used is kept on this device; past the limit, the key is dropped. */
import { readLocal, removeLocal, writeLocal } from '../lib/deviceStorage.ts';
import { userId } from '../state/session.ts';

const MINUTE_MS = 60_000;
const DEFAULT_MINUTES = 60;
const SAVE_EVERY_MS = 3000;

const limitName = () => `bt-lock:${userId()}`;
const seenName = () => `bt-seen:${userId()}`;
let lastSeen = 0;
let lastSaved = 0;

/** Minutes without use before locking; 0 means never. */
export function autoLockMinutes() {
  const saved = readLocal(limitName());
  return saved === null || !(Number(saved) >= 0) ? DEFAULT_MINUTES : Number(saved);
}
export const forgetAutoLock = () => [limitName(), seenName()].forEach(removeLocal);
export const setAutoLockMinutes = (minutes: string) => writeLocal(limitName(), minutes);

export function isIdleTooLong() {
  const minutes = autoLockMinutes();
  const seen = Math.max(lastSeen, Number(readLocal(seenName())) || 0);
  return minutes > 0 && seen > 0 && Date.now() - seen > minutes * MINUTE_MS;
}
export function recordActivity({ now = false } = {}) {
  const time = Date.now();
  if (!now && time - lastSaved < SAVE_EVERY_MS) {
    return;
  }
  lastSaved = lastSeen = time;
  writeLocal(seenName(), time);
}
