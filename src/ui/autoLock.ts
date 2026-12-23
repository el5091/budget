import { lockIfIdle } from '../app/vault.ts';
import { $, $select } from '../lib/dom.ts';
import { autoLockMinutes, recordActivity, setAutoLockMinutes } from '../security/autoLock.ts';
import { session } from '../state/session.ts';
import { toast } from './toast.ts';

const CHECK_EVERY_MS = 10_000;
const LIMIT_NAMES: Record<number, string> = { 5: '5 minutes', 15: '15 minutes', 60: '1 hour', 1440: 'a day' };

export function drawAutoLock() {
  const minutes = autoLockMinutes();
  $select('#al').value = String(minutes);
  $('#lk-rl').textContent = `Stay unlocked on this device${
    minutes ? ` until it sits unused for ${LIMIT_NAMES[minutes] ?? `${minutes} minutes`}` : ''
  }`;
}

export function initAutoLock() {
  // before anything else sees the tap or key, so a locked budget cannot be touched
  const onUse = (event: Event) => {
    if (!session.key) {
      return;
    }
    if (lockIfIdle()) {
      event.preventDefault();
      event.stopPropagation();
    } else {
      recordActivity();
    }
  };
  document.addEventListener('pointerdown', onUse, true);
  document.addEventListener('keydown', onUse, true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      lockIfIdle();
    }
  });
  setInterval(lockIfIdle, CHECK_EVERY_MS);
  $('#al').addEventListener('change', () => {
    setAutoLockMinutes($select('#al').value);
    drawAutoLock();
    toast('Auto-lock updated for this device');
  });
}
