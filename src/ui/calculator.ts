/* Sums in number boxes. The answer shows under the box while typing and replaces the sum afterwards.
   Phone number pads have no + or −, so on touch the operators are offered there too. */
import { SUM_CHARACTERS, isSum } from '../lib/arithmetic.ts';
import { closest, hidePopover, showPopover } from '../lib/dom.ts';
import { NUMBER_BOX, roundedAnswer, settle } from '../lib/numberBox.ts';
import { onLockScreen } from './lockScreen.ts';
import { touchScreen } from './touchScreen.ts';

const KEYS = [
  { key: '+', name: 'Plus' },
  { key: '−', name: 'Minus' },
  { key: '×', name: 'Times' },
  { key: '÷', name: 'Divided by' },
  { key: '(', name: 'Open bracket' },
  { key: ')', name: 'Close bracket' },
];
const EDGE = 8;
const GAP = 6;

const strip = document.createElement('div');
const answer = document.createElement('output');
let box: HTMLInputElement | null = null;

const numberBoxOf = (event: Event) =>
  event.target instanceof HTMLInputElement && event.target.matches(NUMBER_BOX) ? event.target : null;

function draw() {
  if (!box) {
    return;
  }
  const result = isSum(box.value) ? roundedAnswer(box) : null;
  answer.textContent =
    result === null ? '' : `= ${result.toLocaleString('en-US', { maximumFractionDigits: 6 })}`;
  if (result === null && !touchScreen.matches) {
    hidePopover(strip);
    strip.remove();
    return;
  }
  if (!strip.isConnected) {
    // inside an open window, or it could not be tapped
    (box.closest('dialog') ?? document.body).append(strip);
  }
  showPopover(strip);
  place();
}
function place() {
  if (!box || !strip.isConnected) {
    return;
  }
  const { left, top, bottom } = box.getBoundingClientRect();
  const visibleBottom = visualViewport ? visualViewport.offsetTop + visualViewport.height : innerHeight;
  const fitsBelow = bottom + GAP + strip.offsetHeight <= visibleBottom;
  strip.style.left = `${Math.max(EDGE, Math.min(left, innerWidth - strip.offsetWidth - EDGE))}px`;
  strip.style.top = `${fitsBelow ? bottom + GAP : top - GAP - strip.offsetHeight}px`;
}
function close() {
  box = null;
  answer.textContent = '';
  strip.remove();
}

export function initCalculator() {
  strip.id = 'calc';
  strip.popover = 'manual';
  strip.innerHTML = KEYS.map(
    ({ key, name }) => `<button type="button" data-key="${key}" aria-label="${name}">${key}</button>`,
  ).join('');
  strip.append(answer);

  strip.addEventListener('mousedown', (event) => event.preventDefault()); // the box keeps the keyboard
  strip.addEventListener('click', (event) => {
    const key = closest(event, '[data-key]')?.dataset.key;
    if (key && box) {
      box.setRangeText(
        key,
        box.selectionStart ?? box.value.length,
        box.selectionEnd ?? box.value.length,
        'end',
      );
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });

  document.addEventListener('focusin', (event) => {
    close();
    box = numberBoxOf(event);
    draw();
  });
  document.addEventListener('focusout', close);
  document.addEventListener('beforeinput', (event) => {
    if (numberBoxOf(event) && !SUM_CHARACTERS.test(event.data ?? '')) {
      event.preventDefault();
    }
  });
  document.addEventListener('input', (event) => {
    numberBoxOf(event)?.removeAttribute('aria-invalid');
    draw();
  });
  // before anything else reads the box
  document.addEventListener(
    'change',
    (event) => {
      const changed = numberBoxOf(event);
      if (changed) {
        settle(changed);
      }
    },
    true,
  );
  document.addEventListener('scroll', place, true);
  visualViewport?.addEventListener('resize', place);
  onLockScreen(close);
}
