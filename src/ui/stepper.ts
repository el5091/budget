/* − and + around a number: 5 points of a percent, $10 of an amount. */
import { closest } from '../lib/dom.ts';
import { numberAttributes } from '../lib/numberBox.ts';
import { clamp, roundCents, toNumber } from '../lib/numbers.ts';

const STEP = { percent: 5, amount: 10 };

export const stepper = (attributes: string, name: string) =>
  `<span class="stp"><button type="button" data-stp="-1" aria-label="Less for ${name}">−</button><input ${numberAttributes()} ${attributes}><button type="button" data-stp="1" aria-label="More for ${name}">+</button></span>`;

export function initStepper() {
  document.addEventListener('click', (event) => {
    const button = closest(event, '[data-stp]');
    if (!button) {
      return;
    }
    const input = button.parentElement!.querySelector('input')!;
    const isPercent = input.max === '100';
    const change = Number(button.dataset.stp) * (isPercent ? STEP.percent : STEP.amount);
    input.value = String(roundCents(clamp(toNumber(input.value) + change, 0, isPercent ? 100 : Infinity)));
    for (const type of ['input', 'change']) {
      input.dispatchEvent(new Event(type, { bubbles: true }));
    }
  });
}
