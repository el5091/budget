/* The strength bar and "Suggest a strong one", only where a password or passphrase is being created. */
import { $, $input } from '../lib/dom.ts';
import {
  MIN_LENGTH,
  estimateBits,
  passwordProblem,
  strengthLevel,
  suggestPassphrase,
} from '../security/passwordRules.ts';
import { emailParts } from '../state/session.ts';
import { lockMode } from './lockScreen.ts';
import { setPasswordVisible } from './passwordToggle.ts';
import { isChoosingPassword } from './signIn.ts';

interface NewPasswordField {
  id: string;
  /** Second box for typing it again. */
  repeatId?: string;
  isActive: () => boolean;
  personal: () => string[];
  /** Shown while the suggestion is used as it is. */
  reminder: string;
  suggestion?: string;
}

const UNRECOVERABLE = 'Save it in your password manager before you continue — nobody can reset it for you.';
const FIELDS: NewPasswordField[] = [
  {
    id: 'au-p',
    isActive: () => isChoosingPassword(),
    personal: () => emailParts($input('#au-e').value.trim()),
    reminder: 'Save it in your password manager.',
  },
  {
    id: 'my-n',
    isActive: () => !$('#my-nl').hidden,
    personal: () => emailParts(),
    reminder: 'Save it in your password manager.',
  },
  {
    id: 'lk-p1',
    repeatId: 'lk-p2',
    isActive: () => lockMode() === 'create' || lockMode() === 'recover',
    personal: () => emailParts(),
    reminder: UNRECOVERABLE,
  },
  {
    id: 'cp-n',
    repeatId: 'cp-n2',
    isActive: () => true,
    personal: () => emailParts(),
    reminder: UNRECOVERABLE,
  },
];
const LEVEL_NAMES = ['', '', '', 'Good', 'Strong'];

function addMeter(field: NewPasswordField) {
  const input = $input(`#${field.id}`);
  const box = document.createElement('div');
  box.className = 'stw';
  box.innerHTML = `<div class="st" id="${field.id}-st" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <p class="stx" id="${field.id}-ru">At least ${MIN_LENGTH} characters. No common passwords, keyboard runs (qwer), sequences (1234) or your email.</p>
    <p class="stx" id="${field.id}-tx" role="status"></p>
    <p class="sgv" id="${field.id}-sv"></p>
    <button type="button" class="sg" id="${field.id}-sg">Suggest a strong one</button>`;
  input.closest('label')!.after(box);
  input.setAttribute('aria-describedby', `${field.id}-ru ${field.id}-tx`);
  input.addEventListener('input', updateStrength);
  input.addEventListener('visibility', updateStrength);
  $(`#${field.id}-sg`).addEventListener('click', () => {
    field.suggestion = suggestPassphrase();
    for (const id of [field.id, field.repeatId]) {
      if (id) {
        $input(`#${id}`).value = field.suggestion;
      }
    }
    setPasswordVisible(input, true);
  });
}

function drawMeter(field: NewPasswordField) {
  const input = $input(`#${field.id}`);
  const { value } = input;
  const bar = $(`#${field.id}-st`);
  const message = $(`#${field.id}-tx`);
  const suggestion = $(`#${field.id}-sv`);
  if (!value) {
    field.suggestion = undefined;
  }
  const isSuggestion = !!value && value === field.suggestion;
  const problem = value ? passwordProblem(value, field.personal()) : '';
  const level = !value ? 0 : problem ? 1 : strengthLevel(estimateBits(value, field.personal()));

  bar.parentElement!.hidden = !field.isActive();
  bar.hidden = !value;
  bar.dataset.l = String(level);
  $(`#${field.id}-ru`).hidden = !!value;
  const text = (problem || LEVEL_NAMES[level]) + (isSuggestion ? `. ${field.reminder}` : '');
  if (message.textContent !== text) {
    message.textContent = text; // only when it changed, or screen readers repeat it
  }
  message.hidden = !value;
  const showInFull = isSuggestion && input.type === 'text';
  suggestion.textContent = showInFull ? value : '';
  suggestion.hidden = !showInFull;
}
export function updateStrength() {
  FIELDS.forEach(drawMeter);
}

export function initPasswordStrength() {
  FIELDS.forEach(addMeter);
  $('#au-e').addEventListener('input', updateStrength);
}
