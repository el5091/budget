import { roundCents } from '../lib/numbers.ts';

/* − / + for targets: 5 points of a percent target, $10 of a flat one */
export const stepper = (attrs, name) =>
  `<span class="stp"><button type="button" data-stp="-1" aria-label="Less for ${name}">−</button><input type="number" min="0" step="1" inputmode="decimal" ${attrs}><button type="button" data-stp="1" aria-label="More for ${name}">+</button></span>`;

export function initStepper() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-stp]');
    if (!b) return;
    const i = b.parentElement.querySelector('input'),
      pct = i.max === '100',
      v = (+i.value || 0) + b.dataset.stp * (pct ? 5 : 10);
    i.value = roundCents(Math.max(0, pct ? Math.min(100, v) : v));
    for (const t of ['input', 'change']) i.dispatchEvent(new Event(t, { bubbles: true }));
  });
}
