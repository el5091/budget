import { changePassphrase } from '../app/vault.ts';
import { $, $button, $dialog, $input } from '../lib/dom.ts';
import { clearInputs, whileBusy } from '../lib/forms.ts';
import { passwordProblem } from '../security/passwordRules.ts';
import { emailParts } from '../state/session.ts';
import { onLockScreen } from './lockScreen.ts';
import { updateStrength } from './passwordStrength.ts';
import { toast } from './toast.ts';

const [CURRENT, NEXT, REPEATED] = ['#cp-o', '#cp-n', '#cp-n2'] as const;

/** What was typed must not wait in the closed window. */
function clear() {
  clearInputs(CURRENT, NEXT, REPEATED);
  $('#cp-e').textContent = '';
  updateStrength();
}
function open() {
  clear();
  $dialog('#cp').showModal();
}
/** Cleared here too: the browser tells of closing a moment later. */
function close() {
  $dialog('#cp').close();
  clear();
}

async function save() {
  const current = $input(CURRENT).value;
  const next = $input(NEXT).value;
  const error = $('#cp-e');
  const problem =
    passwordProblem(next, emailParts()) ||
    (next === current ? 'Pick something different from your current passphrase.' : '') ||
    (next === $input(REPEATED).value ? '' : 'The new passphrases do not match.');
  if (problem) {
    error.textContent = problem;
    return;
  }
  await whileBusy($button('#cp-s'), 'Changing…', async () => {
    try {
      if (!(await changePassphrase(current, next))) {
        error.textContent = 'Current passphrase is not right.';
        return;
      }
      close();
      toast('Passphrase changed — your other devices will ask for it');
    } catch {
      error.textContent = 'Could not save — check your connection and try again.';
    }
  });
}

export function initChangePassphrase() {
  $('#cpb').addEventListener('click', open);
  $('#cp-c').addEventListener('click', close);
  $dialog('#cp').addEventListener('close', () => {
    if (!$dialog('#cp').open) {
      clear();
    }
  });
  onLockScreen(clear);
  $('#cp-s').addEventListener('click', save);
}
