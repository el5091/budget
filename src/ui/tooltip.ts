/* Tooltips: anything with data-tip. */
import { hidePopover, showPopover } from '../lib/dom.ts';
import { onLockScreen } from './lockScreen.ts';
import { clamp } from '../lib/numbers.ts';
import { touchScreen } from './touchScreen.ts';

const GAP = 8;
const tooltip = document.createElement('div');

function hide() {
  tooltip.textContent = '';
  hidePopover(tooltip);
}
function showFor(target: EventTarget | null) {
  const owner = target instanceof Element ? target.closest<HTMLElement>('[data-tip]') : null;
  if (!owner || touchScreen.matches) {
    return hide();
  }
  tooltip.textContent = owner.dataset.tip!;
  showPopover(tooltip);
  const box = owner.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = tooltip;
  const above = box.top - height - GAP;
  tooltip.style.left = `${clamp(box.left + box.width / 2 - width / 2, GAP, Math.max(GAP, innerWidth - width - GAP))}px`;
  tooltip.style.top = `${above < GAP ? box.bottom + GAP : above}px`;
}

export function initTooltip() {
  tooltip.id = 'tip';
  tooltip.setAttribute('popover', 'manual');
  tooltip.setAttribute('aria-hidden', 'true');
  document.body.append(tooltip);
  document.addEventListener('mouseover', (e) => showFor(e.target));
  document.addEventListener('focusin', (e) => {
    if (e.target instanceof Element && e.target.matches(':focus-visible')) {
      showFor(e.target);
    }
  });
  for (const type of ['pointerdown', 'focusout', 'scroll']) {
    document.addEventListener(type, hide, true);
  }
  onLockScreen(hide);
}
