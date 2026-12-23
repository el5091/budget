import { openAccount } from '../app/start.ts';
import { $ } from '../lib/dom.ts';
import { keyRecordCopyName, wipeDeviceKeys } from '../security/keyStore.ts';
import { passwordProblem } from '../security/passwordRules.ts';
import { screen } from '../state/screen.ts';
import { session } from '../state/session.ts';
import { lock } from './lockScreen.ts';
import { updateStrength } from './passwordStrength.ts';
import { toast } from './toast.ts';

export function drawSignIn() {
  updateStrength();
  $('#au-go').textContent = screen.authMode === 'in' ? 'Sign in' : 'Create account';
  $('#au-sw').textContent =
    screen.authMode === 'in' ? 'New here? Create your account' : 'Already have an account? Sign in';
  $('#au-p').autocomplete = screen.authMode === 'in' ? 'current-password' : 'new-password';
  $('#lk-msg').textContent =
    screen.authMode === 'in'
      ? 'Sign in to the account your devices sync through.'
      : 'Create the account your devices sync through. Your budget passphrase comes next — the two are separate.';
}

export let signOutArmedAt = 0;

export async function signOut(btn) {
  if (Date.now() - signOutArmedAt > 4000) {
    signOutArmedAt = Date.now();
    const n = session.store ? session.store.pending : 0;
    btn.textContent = n
      ? `${n} change${n > 1 ? 's' : ''} not synced yet will be lost — tap again`
      : 'Tap again to sign out';
    setTimeout(() => (btn.textContent = btn.dataset.l), 4000);
    return;
  }
  await wipeDeviceKeys();
  try {
    localStorage.removeItem(keyRecordCopyName());
  } catch (e) {}
  if (session.store) await session.store.wipe();
  if (session.remote) await session.remote.signOut();
  try {
    localStorage.removeItem('bt-last-user');
  } catch (e) {}
  location.reload();
}

export function initSignIn() {
  $('#au-sw').onclick = () => {
    screen.authMode = screen.authMode === 'in' ? 'up' : 'in';
    $('#au-err').textContent = '';
    drawSignIn();
  };
  $('#au-f').onsubmit = async (e) => {
    e.preventDefault();
    const em = $('#au-e').value.trim(),
      pw = $('#au-p').value,
      err = $('#au-err'),
      go = $('#au-go');
    err.textContent = '';
    if (!em || !pw) return (err.textContent = 'Enter your email and password.');
    if (screen.authMode === 'up') {
      const no = passwordProblem(pw, [em, em.split('@')[0]]);
      if (no) return (err.textContent = no);
    }
    if (!navigator.onLine) return (err.textContent = 'You are offline — connect to sign in.');
    go.disabled = true;
    go.textContent = screen.authMode === 'in' ? 'Signing in…' : 'Creating…';
    try {
      const r =
        screen.authMode === 'in' ? await session.remote.signIn(em, pw) : await session.remote.signUp(em, pw);
      if (r.confirm) {
        screen.authMode = 'in';
        drawSignIn();
        $('#lk-msg').textContent =
          'Check your email and tap the confirmation link, then come back here and sign in.';
        return;
      }
      if (screen.authMode === 'up') session.newAccountPassword = pw;
      $('#au-p').value = '';
      openAccount(r);
    } catch (x) {
      err.textContent = /invalid login/i.test(x.message)
        ? 'That email or password is not right.'
        : /already registered/i.test(x.message)
          ? 'That email already has an account — sign in instead.'
          : x.message;
    } finally {
      go.disabled = false;
      if (screen.lockMode === 'auth') drawSignIn();
    }
  };
  for (const id of ['#sob', '#lk-so']) {
    const b = $(id);
    b.dataset.l = b.textContent;
    b.onclick = () => signOut(b);
  }
  $('#lockb').onclick = $('#lockf').onclick = () => {
    lock();
    toast('Locked — this device will ask for your passphrase next time');
  };
}
