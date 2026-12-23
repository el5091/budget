import { $ } from '../lib/dom.ts';
import { updateStrength } from './passwordStrength.ts';

/* show/hide eye on every password box; hides again whenever the box goes away */
export function setPasswordVisible(b, show) {
  const i = b.previousElementSibling;
  i.type = show ? 'text' : 'password';
  b.setAttribute('aria-pressed', show);
  b.setAttribute('aria-label', (show ? 'Hide ' : 'Show ') + b.dataset.n);
  b.dataset.tip = b.getAttribute('aria-label');
}

export function hideAllPasswords() {
  for (const b of document.querySelectorAll('.eye')) setPasswordVisible(b, false);
}

export function initPasswordToggle() {
  for (const i of document.querySelectorAll('input[type=password]')) {
    const name = i.parentElement.textContent.trim(),
      w = document.createElement('span'),
      b = document.createElement('button');
    i.setAttribute('aria-label', name);
    i.spellcheck = false;
    i.setAttribute('autocapitalize', 'off');
    i.setAttribute('autocorrect', 'off');
    w.className = 'pw';
    i.replaceWith(w);
    b.type = 'button';
    b.className = 'eye';
    b.dataset.n = i.id === 'au-p' ? 'password' : 'passphrase';
    b.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="sl" d="M4 4l16 16"/></svg>';
    w.append(i, b);
    setPasswordVisible(b, false);
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = (e) => {
      e.preventDefault();
      setPasswordVisible(b, i.type === 'password');
      updateStrength();
    };
  }
  for (const d of ['#cp', '#bk']) $(d).addEventListener('close', hideAllPasswords);
}
