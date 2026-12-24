/* Everything shown before the budget is open. */
import { createVault, eraseEverything, unlock } from '../app/vault.ts';
import { $, $$, $button, $input, confirmTwice } from '../lib/dom.ts';
import { clearInputs, onSubmit } from '../lib/forms.ts';
import { passwordProblem } from '../security/passwordRules.ts';
import { emailParts, session } from '../state/session.ts';
import { drawUnlockButton } from './deviceUnlock.ts';
import { drawAutoLock } from './autoLock.ts';
import { hideAllPasswords } from './passwordToggle.ts';
import { updateStrength } from './passwordStrength.ts';
import { drawSignIn, forgetAccountPassword, wasAccountPassword } from './signIn.ts';

export type LockMode = 'wait' | 'config' | 'auth' | 'create' | 'unlock' | 'lost';

const MESSAGES: Record<LockMode, string> = {
  wait: 'Connecting…',
  config: 'This copy is not connected to a sync server yet.',
  auth: '',
  create:
    'Pick a passphrase. Everything is encrypted with it on your device before it is saved — nobody else can read it, and it cannot be recovered if you forget it.',
  unlock: 'Enter your passphrase to decrypt your budget.',
  lost: '',
};
const BUTTON = { create: 'Create passphrase', unlock: 'Unlock' };

let mode: LockMode | null = 'wait';
export const lockMode = () => mode;

const closers: (() => void)[] = [];
/** The lock screen must be the only thing visible: each part of the app clears itself here. */
export const onLockScreen = (close: () => void) => closers.push(close);

/** Puts the cursor in the first box, unless the person is already in another one. */
function focusField(selector: string) {
  setTimeout(() => {
    const active = document.activeElement;
    const isTyping =
      active?.tagName === 'INPUT' && $('#lock').contains(active) && active.getClientRects().length > 0;
    if (!isTyping) {
      $(selector).focus();
    }
  }, 50);
}

/** What was typed must not wait in the box for whoever locks or opens the app next. */
const clearPassphrase = () => clearInputs('#lk-p1', '#lk-p2');

export function showLockScreen(next: LockMode, message?: string) {
  if ($('#lock').hidden) {
    clearPassphrase();
  }
  closers.forEach((close) => close());
  for (const dialog of $$<HTMLDialogElement>('dialog[open]')) {
    dialog.close();
  }
  hideAllPasswords();
  mode = next;
  updateStrength();
  drawAutoLock();
  document.body.classList.add('locked');
  $('#lock').hidden = false;

  const asksPassphrase = next === 'create' || next === 'unlock';
  $('#au-f').hidden = next !== 'auth';
  $('#lk-cfg').hidden = next !== 'config';
  $('#lk-acct').hidden = !session.user || next === 'auth' || next === 'config';
  $('#lk-f').hidden = !asksPassphrase;
  $('#lk-l2').hidden = next !== 'create';
  const offersDevice = drawUnlockButton(next === 'unlock');
  $('#lk-reset').hidden = next !== 'unlock' && next !== 'lost';
  $('#lk-err').textContent = '';
  $('#lk-go').textContent = next === 'create' ? BUTTON.create : BUTTON.unlock;
  $input('#lk-p1').autocomplete = next === 'create' ? 'new-password' : 'current-password';
  $('#lk-msg').textContent = message || MESSAGES[next];
  if (next === 'auth') {
    drawSignIn();
    focusField('#au-e');
  } else if (offersDevice) {
    focusField('#lk-pk');
  } else if (asksPassphrase) {
    focusField('#lk-p1');
  }
}
export function hideLockScreen() {
  clearPassphrase();
  hideAllPasswords();
  mode = null;
  forgetAccountPassword();
  updateStrength();
  document.body.classList.remove('locked');
  $('#lock').hidden = true;
}

function newPassphraseProblem(passphrase: string, repeated: string) {
  const problem = passwordProblem(passphrase, emailParts());
  if (problem) {
    return problem;
  }
  if (wasAccountPassword(passphrase)) {
    return 'Use something different from your account password.';
  }
  return passphrase === repeated ? '' : 'The two passphrases do not match.';
}

async function submitPassphrase() {
  const passphrase = $input('#lk-p1').value;
  const remember = $input('#lk-rem').checked;
  const error = $('#lk-err');
  const button = $button('#lk-go');
  const isNew = mode === 'create';
  const problem = isNew ? newPassphraseProblem(passphrase, $input('#lk-p2').value) : '';
  if (problem) {
    error.textContent = problem;
    return;
  }
  button.disabled = true;
  button.textContent = isNew ? 'Securing…' : 'Unlocking…';
  try {
    if (isNew) {
      await createVault(passphrase, remember);
    } else if (!(await unlock(passphrase, remember))) {
      error.textContent = 'That passphrase did not work.';
      return;
    }
  } catch {
    error.textContent = 'Something went wrong — check your connection and try again.';
  } finally {
    button.disabled = false;
    button.textContent = isNew ? BUTTON.create : BUTTON.unlock;
  }
}

export function initLockScreen() {
  onSubmit('#lk-f', submitPassphrase);
  confirmTwice(
    $button('#lk-reset'),
    { ask: () => 'This erases every entry for good. Tap again to confirm.', ms: 5000 },
    eraseEverything,
  );
}
