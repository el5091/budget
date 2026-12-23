import { readLocal, writeLocal } from '../lib/deviceStorage.ts';
import { $ } from '../lib/dom.ts';
import { session } from '../state/session.ts';
import { lock } from '../ui/lockScreen.ts';
import { toast } from '../ui/toast.ts';

export const activity = { lastSeen: 0, lastSaved: 0 };

export const autoLockMinutes = () => {
  const v = readLocal('bt-lock:' + session.userId);
  return v === null || !(+v >= 0) ? 60 : +v;
};

export const isIdleTooLong = () => {
  const m = autoLockMinutes(),
    s = Math.max(activity.lastSeen, +readLocal('bt-seen:' + session.userId) || 0);
  return m > 0 && s > 0 && Date.now() - s > m * 6e4;
};

export function recordActivity() {
  const n = Date.now();
  if (n - activity.lastSaved < 3000) return;
  activity.lastSaved = activity.lastSeen = n;
  writeLocal('bt-seen:' + session.userId, n);
}

export function lockIfIdle() {
  if (session.key && isIdleTooLong()) {
    lock('Locked after a while without use. Enter your passphrase to continue.');
    return true;
  }
  return false;
}

export function drawAutoLock() {
  const m = autoLockMinutes();
  $('#al').value = m;
  $('#lk-rl').textContent =
    'Stay unlocked on this device' +
    (m
      ? ` until it sits unused for ${{ 5: '5 minutes', 15: '15 minutes', 60: '1 hour', 1440: 'a day' }[m] || m + ' minutes'}`
      : '');
}

export function initAutoLock() {
  for (const ev of ['pointerdown', 'keydown'])
    document.addEventListener(
      ev,
      (e) => {
        if (!session.key) return;
        if (lockIfIdle()) {
          e.preventDefault();
          e.stopPropagation();
        } else recordActivity();
      },
      true,
    );
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') lockIfIdle();
  });
  setInterval(lockIfIdle, 10000);
  $('#al').onchange = () => {
    writeLocal('bt-lock:' + session.userId, $('#al').value);
    drawAutoLock();
    toast('Auto-lock updated for this device');
  };
}
