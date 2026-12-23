import { readLocal, writeLocal } from '../lib/deviceStorage.ts';
import { $ } from '../lib/dom.ts';
import { newId } from '../lib/numbers.ts';
import { activity, drawAutoLock, isIdleTooLong, recordActivity } from '../security/autoLock.ts';
import { importDataKey, seal, unseal, unwrapDataKey, wrapDataKey } from '../security/crypto.ts';
import {
  keyIdOf,
  keyRecordCopyName,
  readDeviceKey,
  rememberedKeyName,
  saveDeviceKey,
  saveKeyRecord,
  wipeDeviceKeys,
} from '../security/keyStore.ts';
import { passwordProblem } from '../security/passwordRules.ts';
import {
  drawUnreadableNotice,
  loadedCollections,
  openSealedRecords,
  sealedRecords,
  unreadableCounts,
} from '../state/loadRecords.ts';
import { records } from '../state/records.ts';
import { screen } from '../state/screen.ts';
import { session } from '../state/session.ts';
import { ownNames, updateStrength } from './passwordStrength.ts';
import { hideAllPasswords } from './passwordToggle.ts';
import { closePicker } from './picker.ts';
import { render } from './render.ts';
import { closeSetup } from './setup.ts';
import { drawSignIn } from './signIn.ts';
import { drawSplit, splitEditors } from './splitEditor.ts';
import { hideTooltip } from './tooltip.ts';

/* the lock screen must be the only thing visible: close every window and empty what was typed or shown in it */
export function closeEverything() {
  closePicker();
  hideTooltip();
  $('#pdc').innerHTML = '';
  screen.paydayKey = '';
  for (const k in splitEditors) splitEditors[k].rows = [];
  drawSplit('p');
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  $('#ed-f').innerHTML = '';
  screen.editing = null;
  closeSetup();
  screen.setupOffered = false;
  $('#bk-x').value = '';
  $('#toast').classList.remove('show');
  $('#toast').textContent = '';
  for (const i of document.querySelectorAll('#add input:not([type=date])')) i.value = '';
  $('#e-hint').textContent = '';
}

/* put the cursor in the first box, unless the person is already in another one */
export const focusLockField = (s) =>
  setTimeout(() => {
    const a = document.activeElement;
    if (!(a && a.tagName === 'INPUT' && $('#lock').contains(a) && a.getClientRects().length)) $(s).focus();
  }, 50);

export function showLockScreen(m, msg) {
  if (m !== null) {
    closeEverything();
    drawAutoLock();
  }
  hideAllPasswords();
  screen.lockMode = m;
  updateStrength();
  const on = m !== null;
  $('#lock').hidden = !on;
  document.body.classList.toggle('locked', on);
  if (!on) return;
  $('#au-f').hidden = m !== 'auth';
  $('#lk-cfg').hidden = m !== 'config';
  $('#lk-acct').hidden = !(session.account && m !== 'auth' && m !== 'config');
  $('#lk-f').hidden = !(m === 'create' || m === 'unlock');
  $('#lk-l2').hidden = m !== 'create';
  $('#lk-reset').hidden = m !== 'unlock' && m !== 'lost';
  $('#lk-err').textContent = '';
  $('#lk-go').textContent = m === 'create' ? 'Create passphrase' : 'Unlock';
  $('#lk-p1').autocomplete = m === 'create' ? 'new-password' : 'current-password';
  $('#lk-msg').textContent =
    msg ||
    (m === 'config'
      ? 'This copy is not connected to a sync server yet.'
      : m === 'auth'
        ? ''
        : m === 'wait'
          ? 'Connecting…'
          : m === 'create'
            ? 'Pick a passphrase. Everything is encrypted with it on your device before it is saved — nobody else can read it, and it cannot be recovered if you forget it.'
            : 'Enter your passphrase to decrypt your budget.');
  if (m === 'auth') {
    drawSignIn();
    focusLockField('#au-e');
  } else if (m === 'create' || m === 'unlock') focusLockField('#lk-p1');
}

export const hasSealedRecords = () => Object.values(sealedRecords).some((l) => l.some((x) => x.d && x.d.ct));

/* no key record: a brand-new account may pick a passphrase, but if encrypted entries exist a new one would make them unreadable for good */
export function askForPassphrase(msg) {
  session.keyRecordCopy = null;
  if (session.keyRecord) return showLockScreen('unlock', msg);
  if (!hasSealedRecords()) {
    try {
      localStorage.removeItem(keyRecordCopyName());
    } catch (e) {}
    return showLockScreen('create', msg);
  }
  try {
    session.keyRecordCopy = JSON.parse(readLocal(keyRecordCopyName()) || 'null');
  } catch (e) {}
  if (session.keyRecordCopy)
    showLockScreen(
      'unlock',
      'Your key record is missing from the sync server, but this device kept a copy. Enter your passphrase to repair it.',
    );
  else
    showLockScreen(
      'lost',
      'Your key record is missing from the sync server, so your entries can’t be opened here. They are still stored. Open the app on a device you already use and enter your passphrase there to repair it. If you have no such device, start over below and restore a backup.',
    );
}

export async function onKeyRecordChange() {
  if (session.key) {
    if (session.keyRecord && keyIdOf(session.keyRecord) === session.unlockedKeyId)
      try {
        await unseal(session.keyRecord.check, 'check');
        return;
      } catch (e) {}
    if (session.keyRecord)
      try {
        localStorage.removeItem(keyRecordCopyName());
      } catch (e) {}
    return lock(
      session.keyRecord ? 'Your passphrase was changed on another device. Enter the new one.' : undefined,
    );
  }
  if (!session.keyRecord) return askForPassphrase();
  const k = await readDeviceKey(rememberedKeyName());
  if (!k || isIdleTooLong()) wipeDeviceKeys();
  else {
    try {
      await unseal(session.keyRecord.check, 'check', k);
      return finishUnlock(k);
    } catch (e) {
      wipeDeviceKeys();
    }
  }
  askForPassphrase();
}

export async function finishUnlock(k) {
  session.key = k;
  session.unlockedKeyId = keyIdOf(session.keyRecord);
  session.newAccountPassword = '';
  writeLocal(keyRecordCopyName(), JSON.stringify(session.keyRecord));
  activity.lastSaved = 0;
  recordActivity();
  showLockScreen(null);
  for (const x in records) openSealedRecords(x);
}

export function lock(msg) {
  session.key = null;
  wipeDeviceKeys();
  for (const x in records) records[x] = [];
  for (const x in unreadableCounts) delete unreadableCounts[x];
  loadedCollections.clear();
  render();
  drawUnreadableNotice();
  askForPassphrase(msg);
}

export let resetArmedAt = 0;

export function initLockScreen() {
  $('#lk-f').onsubmit = async (e) => {
    e.preventDefault();
    const p1 = $('#lk-p1').value,
      p2 = $('#lk-p2').value,
      err = $('#lk-err'),
      go = $('#lk-go');
    if (screen.lockMode === 'create') {
      const no =
        passwordProblem(p1, ownNames()) ||
        (p1 === session.newAccountPassword ? 'Use something different from your account password.' : '');
      if (no) return (err.textContent = no);
      if (p1 !== p2) return (err.textContent = 'The two passphrases do not match.');
    }
    go.disabled = true;
    go.textContent = screen.lockMode === 'create' ? 'Securing…' : 'Unlocking…';
    try {
      let k;
      if (screen.lockMode === 'create') {
        const r = crypto.getRandomValues(new Uint8Array(32));
        k = await importDataKey(r);
        await saveKeyRecord(
          await wrapDataKey(p1, r, { kid: newId(), check: await seal({ ok: 1 }, 'check', k) }),
        );
      } else {
        const m = session.keyRecord || session.keyRecordCopy;
        let r;
        try {
          r = await unwrapDataKey(p1, m);
          k = await importDataKey(r);
          await unseal(m.check, 'check', k);
        } catch (x) {
          go.disabled = false;
          go.textContent = 'Unlock';
          return (err.textContent = 'That passphrase did not work.');
        }
        if (m.v !== 2) await saveKeyRecord(await wrapDataKey(p1, r, { kid: newId(), check: m.check }));
        else if (!session.keyRecord) await saveKeyRecord(m);
      }
      if ($('#lk-rem').checked) saveDeviceKey(rememberedKeyName(), k);
      $('#lk-p1').value = $('#lk-p2').value = '';
      go.disabled = false;
      finishUnlock(k);
    } catch (x) {
      go.disabled = false;
      showLockScreen(screen.lockMode);
      $('#lk-err').textContent = 'Something went wrong — check your connection and try again.';
    }
  };
  $('#lk-reset').onclick = async () => {
    const b = $('#lk-reset');
    if (Date.now() - resetArmedAt > 5000) {
      resetArmedAt = Date.now();
      b.textContent = 'This erases every entry for good. Tap again to confirm.';
      setTimeout(() => (b.textContent = 'Forgot it? Erase everything and start over'), 5000);
      return;
    }
    b.disabled = true;
    if (session.db) {
      for (const k in sealedRecords)
        for (const { id } of sealedRecords[k])
          try {
            await session.db.doc(`${session.base}/${k}/${id}`).delete();
          } catch (e) {}
      try {
        await session.db.doc(`${session.base}/vault/meta`).delete();
      } catch (e) {}
    }
    session.keyRecord = null;
    session.keyRecordCopy = null;
    try {
      localStorage.removeItem(keyRecordCopyName());
    } catch (e) {}
    b.disabled = false;
    b.textContent = 'Forgot it? Erase everything and start over';
    showLockScreen('create');
  };
}
