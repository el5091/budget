import { touchScreen } from './picker.ts';

/* tooltips — anything with data-tip */
export const tooltipEl = document.createElement('div');

export function hideTooltip() {
  tooltipEl.textContent = '';
  try {
    tooltipEl.hidePopover();
  } catch (e) {}
}

export function showTooltip(t) {
  const o = t.closest && t.closest('[data-tip]');
  if (!o || touchScreen.matches) return hideTooltip();
  tooltipEl.textContent = o.dataset.tip;
  if (!tooltipEl.showPopover) return;
  tooltipEl.showPopover();
  const r = o.getBoundingClientRect(),
    w = tooltipEl.offsetWidth,
    h = tooltipEl.offsetHeight;
  tooltipEl.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  tooltipEl.style.top = (r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8) + 'px';
}

export function initTooltip() {
  tooltipEl.id = 'tip';
  tooltipEl.setAttribute('popover', 'manual');
  tooltipEl.setAttribute('aria-hidden', 'true');
  document.body.append(tooltipEl);
  document.addEventListener('mouseover', (e) => showTooltip(e.target));
  document.addEventListener('focusin', (e) => {
    if (e.target.matches(':focus-visible')) showTooltip(e.target);
  });
  for (const ev of ['pointerdown', 'focusout', 'scroll']) document.addEventListener(ev, hideTooltip, true);
}
