import { changePassphrase } from '../app/vault.ts';
import { $, $button, $dialog, $input } from '../lib/dom.ts';
import { clearInputs, whileBusy } from '../lib/forms.ts';
import { passwordProblem } from '../security/passwordRules.ts';
import { emailParts } from '../state/session.ts';
import { updateStrength } from './passwordStrength.ts';
import { toast } from './toast.ts';

const [CURRENT, NEXT, REPEATED] = ['#cp-o', '#cp-n', '#cp-n2'] as const;

function open() {
  clearInputs(CURRENT, NEXT, REPEATED);
  $('#cp-e').textContent = '';
  updateStrength();
  $dialog('#cp').showModal();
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
      $dialog('#cp').close();
      toast('Passphrase changed — your other devices will ask for it');
    } catch {
      error.textContent = 'Could not save — check your connection and try again.';
    }
  });
}

export function initChangePassphrase() {
  $('#cpb').addEventListener('click', open);
  $('#cp-c').addEventListener('click', () => $dialog('#cp').close());
  $('#cp-s').addEventListener('click', save);
}
