import { MONTHS, addDays, addMonths, longDate, monthEnd, toIsoDate } from '../lib/dates.ts';
import { $, esc } from '../lib/dom.ts';
import { clock } from '../state/clock.ts';

/* our own lists, calendar and suggestions — the real <select> / <input type=date> stays in charge of the value, label and
   typing; #dd is drawn over it. On touch it slides up from the bottom, and those controls ignore direct taps (see the CSS)
   so the phone never opens its own picker. */
export let pickerInput = null;

export let pickerKind = '';

export let pickerTop = 0;

export let pickerItem = 0;

export let pickerMonth = '';

export let typedPrefix = '';

export let typedAt = 0;

export let ignoreInput = false;

export let swallowTap = false;

export const touchScreen = matchMedia('(pointer:coarse)');

export const PICKER_FIELDS = 'select,input[type=date]';

export const pickerEl = document.createElement('div');

export const pickerLabel = (s) => {
  const l = s.closest('label');
  return (
    s.getAttribute('aria-label') ||
    (l ? (l.firstElementChild !== s ? l.firstElementChild : l.firstChild).textContent : '')
  );
};

export function openPicker(s, k) {
  if (s.disabled || s.readOnly || (k === 'sel' && !s.options.length)) return;
  closePicker();
  pickerInput = s;
  pickerKind = k;
  pickerTop = s.getBoundingClientRect().top;
  (s.closest('dialog') || document.body).append(pickerEl); // inside an open window, or it could not be tapped
  const sheet = touchScreen.matches && k !== 'sug';
  pickerEl.className = k + (s.closest('#add') ? ' dk' : '') + (sheet ? ' sheet' : '');
  pickerEl.setAttribute('role', k === 'cal' ? 'dialog' : 'listbox');
  pickerEl.setAttribute('aria-label', pickerLabel(s));
  if (k === 'cal') {
    pickerItem = s.value || clock.today;
    pickerMonth = pickerItem.slice(0, 7);
  } else pickerItem = k === 'sel' ? Math.max(0, s.selectedIndex) : -1;
  drawPicker();
  if (pickerEl.showPopover) pickerEl.showPopover();
  s.setAttribute('aria-expanded', 'true');
  s.setAttribute('aria-controls', 'dd');
  if (sheet && document.activeElement) document.activeElement.blur();
  placePicker();
  if (k !== 'cal') highlightItem(pickerItem);
}

export function placePicker() {
  pickerEl.removeAttribute('style');
  if (pickerEl.classList.contains('sheet')) return;
  const r = pickerInput.getBoundingClientRect(),
    below = innerHeight - r.bottom - 14,
    above = r.top - 14;
  if (pickerKind !== 'cal') pickerEl.style.minWidth = r.width + 'px';
  const h = pickerEl.scrollHeight + 2,
    up = h > below && above > below;
  pickerEl.style.maxHeight = pickerKind === 'cal' ? 'none' : Math.min(320, up ? above : below) + 'px';
  pickerEl.style.left = Math.max(8, Math.min(r.left, innerWidth - pickerEl.offsetWidth - 8)) + 'px';
  pickerEl.style.top =
    Math.max(
      8,
      Math.min(
        innerHeight - pickerEl.offsetHeight - 8,
        up ? r.top - 6 - pickerEl.offsetHeight : r.bottom + 6,
      ),
    ) + 'px';
}

export const suggestions = () => {
  const q = pickerInput.value.trim().toLowerCase();
  return q
    ? [...new Set([...$('#' + pickerInput.dataset.list).options].map((o) => o.value))]
        .filter((v) => v.toLowerCase().includes(q) && v.toLowerCase() !== q)
        .slice(-6)
        .reverse()
    : [];
};

export function drawPicker() {
  const head =
    pickerEl.classList.contains('sheet') && pickerKind === 'sel'
      ? `<p class="ph">${esc(pickerLabel(pickerInput))}</p>`
      : '';
  if (pickerKind !== 'cal') {
    pickerEl.innerHTML =
      head +
      (pickerKind === 'sel'
        ? [...pickerInput.options].map((o) => [o.textContent, o.selected])
        : suggestions().map((v) => [v, false])
      )
        .map(
          ([t, on], i) =>
            `<div role="option" id="dd-${i}" data-i="${i}" aria-selected="${on}">${esc(t)}</div>`,
        )
        .join('');
    return;
  }
  const [y, m] = pickerMonth.split('-').map(Number),
    n = new Date(y, m, 0).getDate(),
    lead = new Date(y, m - 1, 1).getDay(),
    min = pickerInput.min || '',
    off = (d) => min && d < min,
    cells = [];
  for (let i = 1 - lead; i <= n || (i - 1 + lead) % 7; i++) cells.push(toIsoDate(new Date(y, m - 1, i)));
  pickerEl.innerHTML = `<div class="ch"><button type="button" data-cm="-1" tabindex="-1" aria-label="Previous month">‹</button><b aria-live="polite">${MONTHS[m - 1]} ${y}</b><button type="button" data-cm="1" tabindex="-1" aria-label="Next month">›</button></div><div class="cg">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => `<span aria-hidden="true">${d}</span>`).join('')}${cells.map((d) => `<button type="button" tabindex="-1" data-d="${d}" id="dd-${d}" class="${d.slice(0, 7) !== pickerMonth ? 'out ' : ''}${d === clock.today ? 'now ' : ''}${d === pickerItem ? 'at' : ''}" aria-label="${longDate(d)}" aria-pressed="${d === pickerInput.value}"${off(d) ? ' disabled' : ''}>${+d.slice(8)}</button>`).join('')}</div><div class="cf"><button type="button" tabindex="-1" data-d="${clock.today}"${off(clock.today) ? ' disabled' : ''}>Today</button></div>`;
  pickerInput.setAttribute('aria-activedescendant', 'dd-' + pickerItem);
}

export function highlightItem(i) {
  pickerItem = i;
  const L = [...pickerEl.querySelectorAll('[data-i]')];
  L.forEach((o, j) => o.classList.toggle('at', j === i));
  if (L[i]) {
    L[i].scrollIntoView({ block: 'nearest' });
    pickerInput.setAttribute('aria-activedescendant', L[i].id);
  }
}

export function highlightDate(d) {
  if (pickerInput.min && d < pickerInput.min) d = pickerInput.min;
  pickerItem = d;
  pickerMonth = d.slice(0, 7);
  drawPicker();
}

export function closePicker() {
  if (!pickerInput) return;
  for (const a of ['aria-expanded', 'aria-controls', 'aria-activedescendant']) pickerInput.removeAttribute(a);
  pickerInput = null;
  try {
    pickerEl.hidePopover();
  } catch (e) {}
  pickerEl.innerHTML = '';
  pickerEl.remove();
}

export function choose(v) {
  const s = pickerInput,
    k = pickerKind;
  if (k === 'sug') v = pickerEl.querySelector(`[data-i="${v}"]`).textContent;
  closePicker();
  if (!s || (k === 'sel' ? s.selectedIndex === v : s.value === v)) return;
  if (k === 'sel') s.selectedIndex = v;
  else s.value = v;
  ignoreInput = true;
  for (const t of ['input', 'change']) s.dispatchEvent(new Event(t, { bubbles: true }));
  ignoreInput = false;
}

export function initPicker() {
  pickerEl.id = 'dd';
  pickerEl.setAttribute('popover', 'manual');
  document.addEventListener(
    'pointerdown',
    (e) => {
      swallowTap = false;
      if (pickerInput && !pickerEl.contains(e.target) && e.target !== pickerInput) {
        swallowTap = pickerEl.classList.contains('sheet');
        closePicker();
      }
    },
    true,
  );
  // or the window behind would take it as a tap outside itself
  document.addEventListener(
    'mousedown',
    (e) => {
      if (swallowTap) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
  document.addEventListener('mousedown', (e) => {
    if (touchScreen.matches || e.button) return;
    const s = e.target.closest(PICKER_FIELDS);
    if (!s) return;
    if (s.tagName === 'SELECT') {
      e.preventDefault();
      s.focus();
      if (pickerInput === s) closePicker();
      else openPicker(s, 'sel');
    } else if (pickerInput !== s) openPicker(s, 'cal');
  });
  document.addEventListener(
    'click',
    (e) => {
      if (swallowTap) {
        swallowTap = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      } // the tap that closed a sheet does nothing else
      if (!touchScreen.matches) {
        if (e.target.matches('input[type=date]')) e.preventDefault();
        return;
      }
      if (pickerEl.contains(e.target)) return;
      const l = e.target.closest('label');
      let c = l && l.control && l.control.matches(PICKER_FIELDS) ? l.control : null;
      if (!c && !l)
        c = [...e.target.querySelectorAll(PICKER_FIELDS)].find((x) => {
          const r = x.getBoundingClientRect();
          return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        });
      if (c) {
        e.preventDefault();
        e.stopPropagation();
        openPicker(c, c.tagName === 'SELECT' ? 'sel' : 'cal');
      }
    },
    true,
  );
  pickerEl.addEventListener('mousedown', (e) => e.preventDefault());
  pickerEl.addEventListener('click', (e) => {
    const m = e.target.closest('[data-cm]'),
      d = e.target.closest('[data-d]'),
      o = e.target.closest('[data-i]');
    if (m) {
      pickerMonth = addMonths(pickerMonth, +m.dataset.cm);
      drawPicker();
    } else if (d) choose(d.dataset.d);
    else if (o) choose(+o.dataset.i);
  });
  pickerEl.addEventListener('mousemove', (e) => {
    const o = e.target.closest('[data-i]');
    if (o && +o.dataset.i !== pickerItem) highlightItem(+o.dataset.i);
  });
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (ignoreInput) return;
    if (t.dataset && t.dataset.list) {
      closePicker();
      pickerInput = t;
      const any = suggestions().length;
      pickerInput = null;
      if (any) openPicker(t, 'sug');
    } else if (t === pickerInput && pickerKind === 'cal' && t.value) highlightDate(t.value);
  });
  document.addEventListener(
    'keydown',
    (e) => {
      const t = e.target,
        k = e.key;
      if (e.defaultPrevented || !t.matches) return;
      if (!pickerInput) {
        if (!t.matches(PICKER_FIELDS)) return;
        const sel = t.tagName === 'SELECT';
        if (
          k === ' ' ||
          k === 'F4' ||
          (sel && k === 'Enter') ||
          (e.altKey && (k === 'ArrowDown' || k === 'ArrowUp'))
        ) {
          e.preventDefault();
          e.stopPropagation();
          openPicker(t, sel ? 'sel' : 'cal');
        }
        return;
      }
      const stop = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      if (k === 'Tab') return closePicker();
      if (k === 'Escape') {
        stop();
        return closePicker();
      }
      if (pickerKind === 'cal') {
        const mv = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[k];
        if (mv) {
          stop();
          highlightDate(addDays(pickerItem, mv));
        } else if (k === 'PageUp' || k === 'PageDown') {
          stop();
          const mo = addMonths(pickerItem.slice(0, 7), k === 'PageUp' ? -1 : 1);
          highlightDate([mo + pickerItem.slice(7), monthEnd(mo)].sort()[0]);
        } else if (k === 'Enter' || k === ' ') {
          stop();
          choose(pickerItem);
        }
        return;
      }
      const n = pickerEl.querySelectorAll('[data-i]').length;
      if (k === 'ArrowDown') {
        stop();
        highlightItem(Math.min(n - 1, pickerItem + 1));
      } else if (k === 'ArrowUp') {
        stop();
        highlightItem(Math.max(0, pickerItem - 1));
      } else if (k === 'Enter') {
        if (pickerItem < 0) return closePicker();
        stop();
        choose(pickerItem);
      } else if (pickerKind === 'sel') {
        stop();
        if (k === ' ') choose(pickerItem);
        else if (k === 'Home') highlightItem(0);
        else if (k === 'End') highlightItem(n - 1);
        else if (k.length === 1) {
          typedPrefix = Date.now() - typedAt > 800 ? k : typedPrefix + k;
          typedAt = Date.now();
          const i = [...pickerEl.querySelectorAll('[data-i]')].findIndex((o) =>
            o.textContent.toLowerCase().startsWith(typedPrefix.toLowerCase()),
          );
          if (i >= 0) highlightItem(i);
        }
      }
    },
    true,
  );
  document.addEventListener('focusout', (e) => {
    if (e.target === pickerInput && !pickerEl.classList.contains('sheet')) closePicker();
  });
  addEventListener('resize', () => {
    if (pickerInput && pickerKind !== 'sug') closePicker();
  });
  // only if the box itself moved, not the page behind a window
  document.addEventListener(
    'scroll',
    (e) => {
      if (
        pickerInput &&
        !pickerEl.contains(e.target) &&
        !pickerEl.classList.contains('sheet') &&
        Math.abs(pickerInput.getBoundingClientRect().top - pickerTop) > 1
      )
        closePicker();
    },
    true,
  );
}
