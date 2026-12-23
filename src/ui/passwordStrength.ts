import { $ } from '../lib/dom.ts';
import {
  estimateBits,
  passwordProblem,
  strengthLevel,
  suggestPassphrase,
} from '../security/passwordRules.ts';
import { screen } from '../state/screen.ts';
import { session } from '../state/session.ts';
import { setPasswordVisible } from './passwordToggle.ts';

export const ownNames = () => {
  const e = (session.account && session.account.email) || '';
  return e ? [e, e.split('@')[0]] : [];
};

export const NEW_PASSWORD_FIELDS = [
  {
    id: 'au-p',
    on: () => screen.authMode === 'up',
    mine: () => {
      const e = $('#au-e').value.trim();
      return [e, e.split('@')[0]];
    },
    note: 'Save it in your password manager.',
  },
  {
    id: 'lk-p1',
    twin: 'lk-p2',
    on: () => screen.lockMode === 'create',
    mine: () => ownNames(),
    note: 'Save it in your password manager before you continue — nobody can recover it.',
  },
  {
    id: 'cp-n',
    twin: 'cp-n2',
    on: () => true,
    mine: () => ownNames(),
    note: 'Save it in your password manager before you continue — nobody can recover it.',
  },
];

export function updateStrength() {
  for (const o of NEW_PASSWORD_FIELDS) {
    const v = $('#' + o.id).value,
      st = $(`#${o.id}-st`),
      tx = $(`#${o.id}-tx`);
    st.parentElement.hidden = !o.on();
    st.hidden = !v;
    if (!v) o.sug = '';
    const no = v ? passwordProblem(v, o.mine()) : '',
      l = !v ? 0 : no ? 1 : strengthLevel(estimateBits(v, o.mine()));
    $(`#${o.id}-ru`).hidden = !!v;
    st.dataset.l = l;
    const m = (no || ['', '', '', 'Good', 'Strong'][l]) + (v && v === o.sug ? '. ' + o.note : '');
    if (tx.textContent !== m) tx.textContent = m;
    tx.hidden = !v;
    const sv = $(`#${o.id}-sv`),
      full = v && v === o.sug && $('#' + o.id).type === 'text';
    sv.textContent = full ? v : '';
    sv.hidden = !full;
  }
}

export function initPasswordStrength() {
  for (const o of NEW_PASSWORD_FIELDS) {
    const i = $('#' + o.id),
      d = document.createElement('div');
    d.className = 'stw';
    d.innerHTML = `<div class="st" id="${o.id}-st" aria-hidden="true"><i></i><i></i><i></i><i></i></div><p class="stx" id="${o.id}-ru">At least 12 characters. No common passwords, keyboard runs (qwer), sequences (1234) or your email.</p><p class="stx" id="${o.id}-tx" role="status"></p><p class="sgv" id="${o.id}-sv"></p><button type="button" class="sg" id="${o.id}-sg">Suggest a strong one</button>`;
    i.closest('label').after(d);
    i.setAttribute('aria-describedby', `${o.id}-ru ${o.id}-tx`);
    i.addEventListener('input', updateStrength);
    $(`#${o.id}-sg`).onclick = () => {
      o.sug = suggestPassphrase();
      for (const x of [o.id, o.twin]) if (x) $('#' + x).value = o.sug;
      setPasswordVisible(i.nextElementSibling, true);
      updateStrength();
    };
  }
  $('#au-e').addEventListener('input', updateStrength);
}
