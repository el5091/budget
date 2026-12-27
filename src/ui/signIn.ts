/* Signing in, joining with an invitation, and getting back in with an emailed code. */
import { leftBehind, removeLeftBehind, signOut } from '../app/account.ts';
import { openAccount } from '../app/start.ts';
import { lock } from '../app/vault.ts';
import { isNoAnswer } from '../lib/async.ts';
import { readLocal, readLocalJson, removeLocal, writeLocal } from '../lib/deviceStorage.ts';
import { $, $$, $button, $input, confirmTwice } from '../lib/dom.ts';
import { clearInputs, onSubmit, textOf } from '../lib/forms.ts';
import { plural } from '../lib/format.ts';
import { passwordProblem } from '../security/passwordRules.ts';
import { emailParts, session } from '../state/session.ts';
import type { User } from '../sync/remote.ts';
import { accountProblem, isAlreadyThePassword, tidyCode } from './accountErrors.ts';
import { lockMode } from './lockScreen.ts';
import { updateStrength } from './passwordStrength.ts';
import { toast } from './toast.ts';

type Mode = 'in' | 'up' | 'forgot' | 'reset' | 'invite' | 'choose';
interface ModeText {
  message: string;
  button: string;
  progress: string;
  password?: 'Account password' | 'New account password' | 'Choose an account password';
  hasCode?: boolean;
  links: [text: string, goesTo: Mode][];
}
const BACK: [string, Mode] = ['Back to sign in', 'in'];
const isInviteOnly = () => !!window.BT_CONFIG?.inviteOnly;
const isReady = () => !!window.BT_CONFIG?.accountsReady;
/** Leaves out what this server cannot do. */
function linksOf({ links }: ModeText): ModeText['links'] {
  return links
    .map(([label, goesTo]): [string, Mode] =>
      goesTo === 'up' && isInviteOnly() ? ['I have an invitation', 'invite'] : [label, goesTo],
    )
    .filter(([, goesTo]) => isReady() || (goesTo !== 'invite' && goesTo !== 'forgot'));
}

const TEXT: Record<Mode, ModeText> = {
  in: {
    message: 'Sign in to the account your devices sync through.',
    button: 'Sign in',
    progress: 'Signing in…',
    password: 'Account password',
    links: [
      ['New here? Create your account', 'up'],
      ['Forgot your password?', 'forgot'],
    ],
  },
  up: {
    message:
      'Create the account your devices sync through. Your budget passphrase comes next — the two are separate.',
    button: 'Create account',
    progress: 'Creating…',
    password: 'Account password',
    links: [['Already have an account? Sign in', 'in']],
  },
  forgot: {
    message:
      'We’ll email you a code to set a new account password. It does not change your passphrase, which you still need to open your budget.',
    button: 'Email me a code',
    progress: 'Sending…',
    links: [['I already have a code', 'reset'], BACK],
  },
  reset: {
    message:
      'If that email has an account, a code is on its way. It works for an hour. A new password also signs out your other devices, within about an hour.',
    button: 'Set password and sign in',
    progress: 'Checking…',
    password: 'New account password',
    hasCode: true,
    links: [['Send a new code', 'forgot'], BACK],
  },
  invite: {
    message:
      'Enter the code from your invitation email and choose an account password. Your budget passphrase comes next — the two are separate.',
    button: 'Join',
    progress: 'Checking…',
    password: 'Choose an account password',
    hasCode: true,
    links: [['My code does not work', 'forgot'], BACK],
  },
  choose: {
    message: 'Your code worked. Choose your account password to finish.',
    button: 'Set password and continue',
    progress: 'Saving…',
    password: 'New account password',
    links: [['Start over', 'in']],
  },
};

let mode: Mode = 'in';
/** Whether the password box is for a new one. */
export const isChoosingPassword = () => mode === 'up' || mode === 'choose' || !!TEXT[mode].hasCode;

/** Kept only until the first unlock, so the passphrase cannot be the same. */
let newAccountPassword = '';
export const wasAccountPassword = (text: string) => !!newAccountPassword && text === newAccountPassword;
export function forgetAccountPassword() {
  newAccountPassword = '';
}

/** Someone their code already signed in, but whose new password is not set yet. */
let codeAccepted: User | null = null;
/** The same, kept on the device: without the password they could never sign in again. */
const PASSWORD_DUE = 'bt-password-due';
/** A password that may have been saved, although no answer came. */
let maybeSaved = '';
/** Whether this person still has to choose a password. */
export function resumePassword(user: User) {
  if (!user.email || readLocal(PASSWORD_DUE) !== user.email.toLowerCase()) {
    return false;
  }
  codeAccepted = user;
  mode = 'choose';
  return true;
}

/** Where a code was sent. A phone may close the app while the person reads the email. */
const CODE_SENT = 'bt-code-sent';
const CODE_LIFE_MS = 60 * 60_000;
function resumeCode() {
  const sent = readLocalJson<{ email: string; at: number }>(CODE_SENT);
  if (sent && Date.now() - sent.at < CODE_LIFE_MS) {
    mode = 'reset';
    $input('#au-e').value = sent.email;
  } else {
    removeLocal(CODE_SENT);
  }
}

export function drawSignIn(message?: string) {
  const text = TEXT[mode];
  updateStrength();
  $('#lk-msg').textContent = message || text.message;
  $('#au-go').textContent = text.button;
  $('#au-el').hidden = mode === 'choose';
  $('#au-cl').hidden = !text.hasCode;
  $('#au-pl').hidden = !text.password;
  $('#au-pn').textContent = text.password ?? '';
  $('#au-p').setAttribute('aria-label', text.password ?? '');
  $input('#au-p').autocomplete = isChoosingPassword() ? 'new-password' : 'current-password';
  $('#au-tm').hidden = mode !== 'up' && mode !== 'invite';
  const links = linksOf(text);
  for (const [i, id] of ['#au-sw', '#au-sw2'].entries()) {
    const button = $button(id);
    button.hidden = !links[i];
    button.textContent = links[i]?.[0] ?? '';
    button.dataset.to = links[i]?.[1] ?? '';
  }
  const left = mode === 'in' ? leftBehind() : null;
  $('#au-rm').hidden = !left;
  $('#au-rmt').textContent = left ? `The encrypted budget of ${left.email} is still on this device.` : '';
}

function goTo(next: Mode) {
  if (codeAccepted) {
    codeAccepted = null;
    removeLocal(PASSWORD_DUE);
    void session.remote!.signOut();
  }
  if (next === 'in') {
    removeLocal(CODE_SENT);
  }
  mode = next;
  clearInputs('#au-c', '#au-p');
  $('#au-err').textContent = '';
  drawSignIn();
  $(textOf('#au-e') && TEXT[mode].hasCode ? '#au-c' : '#au-e').focus();
}

function problemWith(email: string, password: string, code: string) {
  const { password: asksPassword, hasCode } = TEXT[mode];
  if (!email || (asksPassword && !password)) {
    return asksPassword ? 'Enter your email and password.' : 'Enter your email.';
  }
  if (hasCode && !code) {
    return 'Enter the code from the email.';
  }
  return (
    (isChoosingPassword() && passwordProblem(password, emailParts(email))) ||
    (navigator.onLine ? '' : 'You are offline — connect to sign in.')
  );
}

/** The person signed in, or a message when there is another step. */
async function send(email: string, password: string, code: string): Promise<User | string> {
  const remote = session.remote!;
  if (mode === 'in') {
    return remote.signIn(email, password);
  }
  if (mode === 'up') {
    const result = await remote.signUp(email, password);
    if ('confirm' in result) {
      mode = 'in';
      return 'Check your email and tap the confirmation link, then come back here and sign in.';
    }
    return result;
  }
  if (mode === 'forgot') {
    await remote.sendResetCode(email);
    writeLocal(CODE_SENT, JSON.stringify({ email, at: Date.now() }));
    mode = 'reset';
    return '';
  }
  if (!codeAccepted) {
    writeLocal(PASSWORD_DUE, email.toLowerCase());
    codeAccepted = await remote.useCode(email, code, mode === 'invite' ? 'invite' : 'reset');
    removeLocal(CODE_SENT);
    mode = 'choose';
  }
  try {
    await remote.setPassword(password);
  } catch (e) {
    if (isNoAnswer(e)) {
      maybeSaved = password;
    }
    if (maybeSaved !== password || !isAlreadyThePassword(e)) {
      throw e;
    }
  }
  return codeAccepted;
}

async function submit() {
  const email = codeAccepted?.email ?? textOf('#au-e');
  const password = $input('#au-p').value;
  const code = tidyCode($input('#au-c').value);
  const error = $('#au-err');
  const button = $button('#au-go');
  const problem = problemWith(email, password, code);
  error.textContent = problem;
  if (problem) {
    return;
  }
  button.disabled = true;
  button.textContent = TEXT[mode].progress;
  const isNew = isChoosingPassword();
  let message: string | undefined;
  try {
    const result = await send(email, password, code);
    if (typeof result === 'string') {
      message = result;
      return;
    }
    newAccountPassword = isNew ? password : '';
    codeAccepted = null;
    maybeSaved = '';
    removeLocal(PASSWORD_DUE);
    mode = 'in';
    removeLocal(CODE_SENT);
    clearInputs('#au-c', '#au-p');
    void openAccount(result);
  } catch (e) {
    error.textContent = accountProblem(e);
  } finally {
    button.disabled = false;
    if (lockMode() === 'auth') {
      drawSignIn(message);
      if (message === '') {
        $('#au-c').focus();
      }
    }
  }
}

export function initSignIn() {
  for (const part of $$('[data-accounts]')) {
    part.hidden = !isReady();
  }
  resumeCode();
  onSubmit('#au-f', submit);
  for (const id of ['#au-sw', '#au-sw2']) {
    $(id).addEventListener('click', () => goTo($(id).dataset.to as Mode));
  }
  confirmTwice(
    $button('#au-rmb'),
    { ask: () => 'Changes not synced yet will be lost — tap again' },
    async () => {
      await removeLeftBehind(leftBehind()!);
      drawSignIn();
    },
  );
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
