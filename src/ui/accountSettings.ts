/* Changing the account's password or email, and deleting the account. One dialog, a few steps. */
import {
  confirmEmailChange,
  confirmPassword,
  deleteAccount,
  finishDeleting,
  forgetEmailChange,
  isPassphrase,
  pendingEmailChange,
  requestEmailChange,
} from '../app/account.ts';
import { setUser } from '../app/start.ts';
import { $, $button, $dialog, $input } from '../lib/dom.ts';
import { clearInputs, onSubmit, textOf, whileBusy } from '../lib/forms.ts';
import { passwordProblem } from '../security/passwordRules.ts';
import { emailParts, session } from '../state/session.ts';
import { accountProblem, tidyCode } from './accountErrors.ts';
import { updateStrength } from './passwordStrength.ts';
import { toast } from './toast.ts';

/** One press of the button. Closing the dialog or locking the app calls it off, until the last call is sent. */
interface Attempt {
  isOff: () => boolean;
  /** From here on it can't be called off. */
  commit: () => void;
}
type Step = 'password' | 'email' | 'codes' | 'delete';
interface StepText {
  title: string;
  text: () => string;
  button: string;
  progress: string;
  /** The parts of the dialog this step uses. */
  shows: string[];
  /** Returns what is wrong, or nothing when done. */
  run: (attempt: Attempt) => Promise<string | void>;
}
const WRONG_PASSWORD = 'That account password is not right.';
const PARTS = ['#my-pl', '#my-nl', '#my-ml', '#my-c1l', '#my-c2l', '#my-re'];
const INPUTS = ['#my-p', '#my-n', '#my-m', '#my-c1', '#my-c2'];

const STEPS: Record<Step, StepText> = {
  password: {
    title: 'Change account password',
    text: () =>
      'This is what you sign in with. Your passphrase stays the same. Your other devices will be signed out within about an hour.',
    button: 'Change password',
    progress: 'Changing…',
    shows: ['#my-pl', '#my-nl'],
    async run(attempt) {
      const next = $input('#my-n').value;
      const problem = passwordProblem(next, emailParts());
      if (problem) {
        return problem;
      }
      if (await isPassphrase(next)) {
        return 'That is your passphrase. The server sees this password, so it must be a different one.';
      }
      if (!(await confirmPassword($input('#my-p').value))) {
        return WRONG_PASSWORD;
      }
      if (attempt.isOff()) {
        return;
      }
      attempt.commit();
      await session.remote!.setPassword(next);
      forgetEmailChange(); // the server drops those codes
      close();
      toast('Password changed. Your other devices will ask for it within an hour');
    },
  },
  email: {
    title: 'Change email',
    text: () =>
      `You sign in with ${session.user?.email}. We’ll send a code there and one to the new address.`,
    button: 'Email me the codes',
    progress: 'Sending…',
    shows: ['#my-pl', '#my-ml'],
    async run(attempt) {
      const to = textOf('#my-m');
      if (!/^\S+@\S+\.\S+$/.test(to)) {
        return 'Enter the new email.';
      }
      if (to.toLowerCase() === session.user!.email!.toLowerCase()) {
        return 'That is already your email.';
      }
      if (!(await confirmPassword($input('#my-p').value))) {
        return WRONG_PASSWORD;
      }
      if (attempt.isOff()) {
        return;
      }
      await requestEmailChange(to);
      if (!attempt.isOff()) {
        show('codes');
      }
    },
  },
  codes: {
    title: 'Enter the codes',
    text: () => 'Both emails are on their way. The codes work for an hour. You can close this and come back.',
    button: 'Change email',
    progress: 'Checking…',
    shows: ['#my-c1l', '#my-c2l', '#my-re'],
    async run(attempt) {
      const change = pendingEmailChange();
      if (!change) {
        return 'Those codes have expired. Start over to get new ones.';
      }
      const [oldCode, newCode] = [tidyCode($input('#my-c1').value), tidyCode($input('#my-c2').value)];
      if ((!newCode && !change.newDone) || (!oldCode && !change.oldDone)) {
        return 'Enter both codes.';
      }
      try {
        attempt.commit();
        setUser(await confirmEmailChange(oldCode, newCode));
      } finally {
        hideAcceptedCodes();
      }
      close();
      toast('Email changed');
    },
  },
  delete: {
    title: 'Delete your account',
    text: () =>
      'This removes your sign-in and your whole budget from the server and this device, for good. Nobody can bring it back. If you may want it later, save a backup first. Sign out on your other devices before you do this, so no copy stays there.',
    button: 'Delete my account',
    progress: 'Deleting…',
    shows: ['#my-pl'],
    async run(attempt) {
      if (await finishDeleting()) {
        return;
      }
      if (!(await confirmPassword($input('#my-p').value))) {
        return WRONG_PASSWORD;
      }
      if (attempt.isOff()) {
        return;
      }
      attempt.commit();
      await deleteAccount();
    },
  },
};

let step: Step = 'password';
/** Counts openings, so an attempt can tell that the dialog is no longer its own. */
let visit = 0;
let isCommitted = false;
function close() {
  $dialog('#my').close();
  clearInputs(...INPUTS); // now: the browser tells of closing a moment later
}

function hideAcceptedCodes() {
  const change = pendingEmailChange();
  $('#my-c1l').hidden = !!change?.oldDone;
  $('#my-c2l').hidden = !!change?.newDone;
}
function setCommitted(committed: boolean) {
  isCommitted = $button('#my-x').disabled = $button('#my-re').disabled = committed;
}

function show(next: Step) {
  visit++;
  step = next;
  const { title, text, button, shows } = STEPS[step];
  clearInputs(...INPUTS);
  $('#my-h').textContent = title;
  $('#my-t').textContent = text();
  $('#my-er').textContent = '';
  $('#my-go').textContent = button;
  for (const part of PARTS) {
    $(part).hidden = !shows.includes(part);
  }
  updateStrength();
  if (step === 'codes') {
    const change = pendingEmailChange()!;
    hideAcceptedCodes();
    $('#my-c1n').textContent = `Code sent to ${change.from}`;
    $('#my-c2n').textContent = `Code sent to ${change.to}`;
  }
  if (!$dialog('#my').open) {
    $dialog('#my').showModal();
  }
  [...$('#my').querySelectorAll('input')].find((box) => box.getClientRects().length)?.focus();
}

async function submit() {
  const error = $('#my-er');
  error.textContent = navigator.onLine ? '' : 'You are offline. Connect first.';
  if (error.textContent) {
    return;
  }
  const { progress, run } = STEPS[step];
  await whileBusy($button('#my-go'), progress, async () => {
    const mine = visit;
    const attempt = { isOff: () => visit !== mine || !$dialog('#my').open, commit: () => setCommitted(true) };
    let problem: string;
    try {
      problem = (await run(attempt)) ?? '';
    } catch (e) {
      problem = accountProblem(e);
    }
    setCommitted(false);
    if (!attempt.isOff()) {
      error.textContent = problem;
    }
  });
}

export function initAccountSettings() {
  $('#me-pw').addEventListener('click', () => show('password'));
  $('#me-ml').addEventListener('click', () => show(pendingEmailChange() ? 'codes' : 'email'));
  $('#me-del').addEventListener('click', () => show('delete'));
  $('#my-x').addEventListener('click', close);
  $('#my-re').addEventListener('click', () => {
    forgetEmailChange();
    show('email');
  });
  onSubmit('#my-f', submit);
  $('#my').addEventListener('cancel', (event) => {
    if (isCommitted) {
      event.preventDefault();
    }
  });
  $dialog('#my').addEventListener('close', () => {
    if ($dialog('#my').open) {
      return; // the event can come late, after it was opened again
    }
    clearInputs(...INPUTS);
    updateStrength();
    for (const part of ['#my-t', '#my-er', '#my-c1n', '#my-c2n']) {
      $(part).textContent = '';
    }
  });
}
