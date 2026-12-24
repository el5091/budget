/* A show/hide eye on every password box. It hides again whenever the box goes away. */
import { $, $$ } from '../lib/dom.ts';

const EYE =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="sl" d="M4 4l16 16"/></svg>';

const eyes = new Map<HTMLInputElement, { button: HTMLButtonElement; name: string }>();

export function setPasswordVisible(input: HTMLInputElement, visible: boolean) {
  const { button, name } = eyes.get(input)!;
  const label = `${visible ? 'Hide' : 'Show'} ${name}`;
  input.type = visible ? 'text' : 'password';
  button.setAttribute('aria-pressed', String(visible));
  button.setAttribute('aria-label', label);
  button.dataset.tip = label;
  input.dispatchEvent(new Event('visibility'));
}
export function hideAllPasswords() {
  for (const input of eyes.keys()) {
    setPasswordVisible(input, false);
  }
}

function addEye(input: HTMLInputElement) {
  input.setAttribute('aria-label', input.parentElement!.textContent.trim());
  input.spellcheck = false;
  input.setAttribute('autocapitalize', 'off');
  input.setAttribute('autocorrect', 'off');
  const box = document.createElement('span');
  box.className = 'pw';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'eye';
  button.innerHTML = EYE;
  input.replaceWith(box);
  box.append(input, button);
  eyes.set(input, { button, name: /^(au|my)-/.test(input.id) ? 'password' : 'passphrase' });
  setPasswordVisible(input, false);
  button.addEventListener('mousedown', (e) => e.preventDefault()); // keep the cursor in the box
  button.addEventListener('click', () => setPasswordVisible(input, input.type === 'password'));
}

export function initPasswordToggle() {
  $$<HTMLInputElement>('input[type=password]').forEach(addEye);
  for (const dialog of ['#cp', '#pk', '#rk', '#bk', '#my']) {
    $(dialog).addEventListener('close', hideAllPasswords);
  }
}
