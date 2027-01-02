/* Everything shown before the budget is open. */
import { recover } from '../app/recovery.ts';
import { askForPassphrase, createVault, eraseEverything, unlock } from '../app/vault.ts';
import { $, $$, $button, $input, confirmTwice } from '../lib/dom.ts';
import { clearInputs, onSubmit } from '../lib/forms.ts';
import { recoveryKeyProblem } from '../security/recoveryKey.ts';
import { passwordProblem } from '../security/passwordRules.ts';
import { emailParts, session } from '../state/session.ts';
import { drawUnlockButton } from './deviceUnlock.ts';
import { drawAutoLock } from './autoLock.ts';
import { hideAllPasswords } from './passwordToggle.ts';
import { updateStrength } from './passwordStrength.ts';
import { toast } from './toast.ts';
import { drawSignIn, forgetAccountPassword, wasAccountPassword } from './signIn.ts';

export type LockMode = 'wait' | 'config' | 'auth' | 'create' | 'unlock' | 'recover' | 'lost';

const MESSAGES: Record<LockMode, string> = {
  wait: 'Connecting…',
  config: 'This copy is not connected to a sync server yet.',
  auth: '',
  create:
    'Pick a passphrase. It encrypts everything on this device, so nobody else can read it. Nobody can reset it for you: if you forget it, your budget is lost for good. Keep it somewhere safe now. In a few days, the app helps you make a recovery key.',
  unlock: 'Enter your passphrase to decrypt your budget.',
  recover: 'Enter your recovery key and choose a new passphrase. Nothing in your budget changes.',
  lost: '',
};
const BUTTON = { create: 'Create passphrase', unlock: 'Unlock', recover: 'Set passphrase and open' };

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
const clearPassphrase = () => clearInputs('#lk-r', '#lk-p1', '#lk-p2');

const isNewPassphrase = () => mode === 'create' || mode === 'recover';
/** Only while there is a recovery key, which may be known a moment after the lock screen shows. */
export function drawRecoverButton() {
  const canRecover = !!session.recovery && (mode === 'unlock' || mode === 'lost');
  $('#lk-rec').hidden = !canRecover;
}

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

  const asksPassphrase = next === 'create' || next === 'unlock' || next === 'recover';
  $('#au-f').hidden = next !== 'auth';
  $('#lk-cfg').hidden = next !== 'config';
  $('#lk-acct').hidden = !session.user || next === 'auth' || next === 'config';
  $('#lk-f').hidden = !asksPassphrase;
  $('#lk-l2').hidden = !isNewPassphrase();
  $('#lk-lr').hidden = $('#lk-back').hidden = next !== 'recover';
  const label = next === 'recover' ? 'New passphrase' : 'Passphrase';
  $('#lk-ln').textContent = label;
  $('#lk-p1').setAttribute('aria-label', label);
  drawRecoverButton();
  const offersDevice = drawUnlockButton(next === 'unlock');
  $('#lk-reset').hidden = next !== 'unlock' && next !== 'lost';
  $('#lk-err').textContent = '';
  $('#lk-go').textContent = asksPassphrase ? BUTTON[next] : '';
  $input('#lk-p1').autocomplete = isNewPassphrase() ? 'new-password' : 'current-password';
  $('#lk-msg').textContent = message || MESSAGES[next];
  if (next === 'auth') {
    drawSignIn(message);
    focusField('#au-e');
  } else if (offersDevice) {
    focusField('#lk-pk');
  } else if (asksPassphrase) {
    focusField(next === 'recover' ? '#lk-r' : '#lk-p1');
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
  const asked = mode as keyof typeof BUTTON;
  const recoveryKey = $input('#lk-r').value;
  const problem =
    (asked === 'recover' && recoveryKeyProblem(recoveryKey)) ||
    (isNewPassphrase() && newPassphraseProblem(passphrase, $input('#lk-p2').value));
  if (problem) {
    error.textContent = problem;
    return;
  }
  button.disabled = true;
  error.textContent = '';
  button.textContent = asked === 'create' ? 'Securing…' : 'Unlocking…';
  try {
    if (asked === 'create') {
      await createVault(passphrase, remember);
    } else if (asked === 'recover') {
      if (await recover(recoveryKey, passphrase, remember)) {
        toast('New passphrase set. Your other devices will ask for it');
      } else {
        error.textContent = 'That recovery key does not open this budget.';
      }
    } else {
      const isAccountPassword = wasAccountPassword(passphrase);
      if (!(await unlock(passphrase, remember))) {
        error.textContent = isAccountPassword
          ? 'That is your new account password. Your budget opens with your passphrase.'
          : 'That passphrase did not work.';
      } else if (isAccountPassword) {
        toast('Your passphrase and account password are the same. Change one in My account');
      }
    }
  } catch {
    error.textContent = 'Something went wrong — check your connection and try again.';
  } finally {
    button.disabled = false;
    button.textContent = BUTTON[mode as keyof typeof BUTTON] ?? BUTTON[asked];
  }
}

export function initLockScreen() {
  onSubmit('#lk-f', submitPassphrase);
  $('#lk-rec').addEventListener('click', () => {
    clearPassphrase();
    showLockScreen('recover');
  });
  $('#lk-back').addEventListener('click', () => {
    clearPassphrase();
    askForPassphrase();
  });
  confirmTwice(
    $button('#lk-reset'),
    { ask: () => 'This erases every entry for good. Tap again to confirm.', ms: 5000 },
    eraseEverything,
  );
}
