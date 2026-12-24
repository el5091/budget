import { LAST_USER, openAccount } from '../app/start.ts';
import { removeDeviceUnlock } from '../app/deviceUnlock.ts';
import { lock } from '../app/vault.ts';
import { removeLocal } from '../lib/deviceStorage.ts';
import { $, $button, $input, confirmTwice } from '../lib/dom.ts';
import { onSubmit } from '../lib/forms.ts';
import { plural } from '../lib/format.ts';
import { removeKeyRecordCopy, wipeDeviceKeys } from '../security/keyStore.ts';
import { passwordProblem } from '../security/passwordRules.ts';
import { emailParts, session } from '../state/session.ts';
import { lockMode } from './lockScreen.ts';
import { updateStrength } from './passwordStrength.ts';
import { toast } from './toast.ts';

const TEXT = {
  in: {
    button: 'Sign in',
    progress: 'Signing in…',
    other: 'New here? Create your account',
    autocomplete: 'current-password',
    message: 'Sign in to the account your devices sync through.',
  },
  up: {
    button: 'Create account',
    progress: 'Creating…',
    other: 'Already have an account? Sign in',
    autocomplete: 'new-password',
    message:
      'Create the account your devices sync through. Your budget passphrase comes next — the two are separate.',
  },
} as const;

let mode: keyof typeof TEXT = 'in';
export const isSigningUp = () => mode === 'up';

/** Kept only until the first unlock, so the passphrase cannot be the same. */
let newAccountPassword = '';
export const wasAccountPassword = (text: string) => !!newAccountPassword && text === newAccountPassword;

export function forgetAccountPassword() {
  newAccountPassword = '';
}

export function drawSignIn() {
  const text = TEXT[mode];
  updateStrength();
  $('#au-go').textContent = text.button;
  $('#au-sw').textContent = text.other;
  $input('#au-p').autocomplete = text.autocomplete;
  $('#lk-msg').textContent = text.message;
}

function explain(error: unknown) {
  const { message } = error as Error;
  if (/invalid login/i.test(message)) {
    return 'That email or password is not right.';
  }
  if (/already registered/i.test(message)) {
    return 'That email already has an account — sign in instead.';
  }
  return message;
}

async function submit() {
  const email = $input('#au-e').value.trim();
  const password = $input('#au-p').value;
  const error = $('#au-err');
  const button = $button('#au-go');
  const problem =
    !email || !password
      ? 'Enter your email and password.'
      : (isSigningUp() && passwordProblem(password, emailParts(email))) ||
        (navigator.onLine ? '' : 'You are offline — connect to sign in.');
  error.textContent = problem;
  if (problem) {
    return;
  }
  button.disabled = true;
  button.textContent = TEXT[mode].progress;
  let needsConfirming = false;
  try {
    const remote = session.remote!;
    const result = await (isSigningUp() ? remote.signUp(email, password) : remote.signIn(email, password));
    if ('confirm' in result) {
      mode = 'in';
      needsConfirming = true;
      return;
    }
    newAccountPassword = isSigningUp() ? password : '';
    $input('#au-p').value = '';
    void openAccount(result);
  } catch (e) {
    error.textContent = explain(e);
  } finally {
    button.disabled = false;
    if (lockMode() === 'auth') {
      drawSignIn();
    }
    if (needsConfirming) {
      $('#lk-msg').textContent =
        'Check your email and tap the confirmation link, then come back here and sign in.';
    }
  }
}

async function signOut() {
  await wipeDeviceKeys();
  removeKeyRecordCopy();
  removeDeviceUnlock();
  await session.store?.wipe();
  await session.remote?.signOut();
  removeLocal(LAST_USER);
  location.reload();
}

export function initSignIn() {
  onSubmit('#au-f', submit);
  $('#au-sw').addEventListener('click', () => {
    mode = isSigningUp() ? 'in' : 'up';
    $('#au-err').textContent = '';
    drawSignIn();
  });
  const askSignOut = () => {
    const unsent = session.store?.pending ?? 0;
    return unsent
      ? `${unsent} ${plural(unsent, 'change')} not synced yet will be lost — tap again`
      : 'Tap again to sign out';
  };
  for (const id of ['#sob', '#lk-so']) {
    confirmTwice($button(id), { ask: askSignOut }, signOut);
  }
  for (const id of ['#lockb', '#lockf']) {
    $(id).addEventListener('click', () => {
      lock();
      toast('Locked');
    });
  }
}
