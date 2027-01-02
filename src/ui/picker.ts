/* Our own lists, calendar and suggestions. The real <select> or <input type=date> stays in charge of the value,
   label and typing; this is drawn over it. On touch it slides up from the bottom, and those controls ignore
   direct taps (see the CSS) so the phone never opens its own picker. */
import { MONTHS, addDays, addMonths, dayOf, longDate, monthEnd, monthOf, toIsoDate } from '../lib/dates.ts';
import { $, esc, showPopover } from '../lib/dom.ts';
import { clamp } from '../lib/numbers.ts';
import type { IsoDate, IsoMonth } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { iconHtml } from './icons.ts';
import { onLockScreen } from './lockScreen.ts';
import { touchScreen } from './touchScreen.ts';

const PICKABLE = 'select,input[type=date]';
const EDGE = 8;
const MAX_HEIGHT = 320;
const MAX_SUGGESTIONS = 6;
const TYPING_PAUSE_MS = 800;

type Field = HTMLSelectElement | HTMLInputElement;
type Open = { field: Field; top: number } & (
  { kind: 'list' | 'suggestions'; index: number } | { kind: 'calendar'; date: IsoDate; month: IsoMonth }
);

const popup = document.createElement('div');
let open: Open | null = null;
let typed = { text: '', at: 0 };
/** True while we set a value ourselves, so it does not open the suggestions again. */
let isChoosing = false;
export const isChoosingItem = () => isChoosing;
/** The tap that closed a sheet does nothing else. */
let swallowTap = false;

const isSheet = () => popup.classList.contains('sheet');
const isSelect = (field: Field) => field instanceof HTMLSelectElement;
const items = () => [...popup.querySelectorAll<HTMLElement>('[data-i]')];
const kindOf = (field: Field) => (isSelect(field) ? 'list' : 'calendar');
const closestIn = (event: Event, selector: string) =>
  event.target instanceof Element ? event.target.closest<HTMLElement>(selector) : null;

function labelOf(field: Field) {
  const label = field.closest('label');
  const first = label?.firstElementChild;
  const source = first && first !== field ? first : label?.firstChild;
  return field.getAttribute('aria-label') || (source?.textContent ?? '');
}
interface Suggestion {
  value: string;
  /** Shown beside the value. */
  name?: string;
}
/** Earlier entries that contain what is typed, the newest first. A `data-ranked` list is already the answer. */
function suggestionsFor(field: Field): Suggestion[] {
  const typedText = field.value.trim().toLowerCase();
  if (!typedText) {
    return [];
  }
  const all = [...$<HTMLDataListElement>(`#${field.dataset.list}`).options];
  if ('ranked' in field.dataset) {
    return all.map((o) => ({ value: o.value, name: o.text }));
  }
  const options = all.map((o) => o.value);
  const matches = (o: string) => o.toLowerCase().includes(typedText) && o.toLowerCase() !== typedText;
  return [...new Set(options)]
    .filter(matches)
    .slice(-MAX_SUGGESTIONS)
    .reverse()
    .map((value) => ({ value }));
}
/** For suggestions that arrive after the typing: shows them if the person is still in the box. */
export function showSuggestions(field: HTMLInputElement) {
  if (document.activeElement !== field) {
    return;
  }
  const highlighted = open?.field === field && open.kind === 'suggestions' ? open.index : -1;
  const value = items()[highlighted]?.dataset.value;
  closePicker();
  const suggestions = suggestionsFor(field);
  if (suggestions.length) {
    openPicker(field, 'suggestions');
    highlight(suggestions.findIndex((s) => s.value === value));
  }
}

function openPicker(field: Field, kind: Open['kind']) {
  if (field.disabled || (!isSelect(field) && field.readOnly) || (isSelect(field) && !field.options.length)) {
    return;
  }
  closePicker();
  const { top } = field.getBoundingClientRect();
  if (kind === 'calendar') {
    const date = field.value || clock.today;
    open = { field, top, kind, date, month: monthOf(date) };
  } else {
    open = { field, top, kind, index: isSelect(field) ? Math.max(0, field.selectedIndex) : -1 };
  }
  // inside an open window, or it could not be tapped
  (field.closest('dialog') ?? document.body).append(popup);
  const asSheet = touchScreen.matches && kind !== 'suggestions';
  const style = { list: 'sel', suggestions: 'sug', calendar: 'cal' }[kind];
  popup.className = [style, field.closest('#add') ? 'dk' : '', asSheet ? 'sheet' : '']
    .filter(Boolean)
    .join(' ');
  popup.setAttribute('role', kind === 'calendar' ? 'dialog' : 'listbox');
  popup.setAttribute('aria-label', labelOf(field));
  draw();
  showPopover(popup);
  field.setAttribute('aria-expanded', 'true');
  field.setAttribute('aria-controls', 'dd');
  if (asSheet && document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  place();
  if (open.kind !== 'calendar') {
    highlight(open.index);
  }
}

export function closePicker() {
  if (!open) {
    return;
  }
  for (const name of ['aria-expanded', 'aria-controls', 'aria-activedescendant']) {
    open.field.removeAttribute(name);
  }
  open = null;
  popup.innerHTML = '';
  popup.remove();
}

function place() {
  popup.removeAttribute('style');
  if (!open || isSheet()) {
    return;
  }
  const isCalendar = open.kind === 'calendar';
  const box = open.field.getBoundingClientRect();
  const below = innerHeight - box.bottom - 14;
  const above = box.top - 14;
  if (!isCalendar) {
    popup.style.minWidth = `${box.width}px`;
  }
  const height = popup.scrollHeight + 2;
  const goesUp = height > below && above > below;
  popup.style.maxHeight = isCalendar ? 'none' : `${Math.min(MAX_HEIGHT, goesUp ? above : below)}px`;
  const left = Math.min(box.left, innerWidth - popup.offsetWidth - EDGE);
  const top = goesUp ? box.top - 6 - popup.offsetHeight : box.bottom + 6;
  popup.style.left = `${Math.max(EDGE, left)}px`;
  popup.style.top = `${Math.max(EDGE, Math.min(innerHeight - popup.offsetHeight - EDGE, top))}px`;
}

/** With an icon, the two stay together as one item of the row. */
const optionFace = ({ textContent, dataset }: HTMLOptionElement) =>
  dataset.icon ? `<div>${iconHtml(dataset.icon)}${esc(textContent)}</div>` : esc(textContent);

function draw() {
  if (!open) {
    return;
  }
  if (open.kind === 'calendar') {
    popup.innerHTML = calendarHtml(open.field as HTMLInputElement, open.date, open.month);
    open.field.setAttribute('aria-activedescendant', `dd-${open.date}`);
    return;
  }
  const { field } = open;
  const options = isSelect(field)
    ? [...field.options].map((o) => ({ html: optionFace(o), selected: o.selected, value: '' }))
    : suggestionsFor(field).map(({ value, name }) => ({
        html: name ? `<b>${esc(value)}</b><span>${esc(name)}</span>` : esc(value),
        selected: false,
        value,
      }));
  const heading = isSheet() && isSelect(field) ? `<p class="ph">${esc(labelOf(field))}</p>` : '';
  popup.innerHTML =
    heading +
    options
      .map(
        ({ html, selected, value }, i) =>
          `<div role="option" id="dd-${i}" data-i="${i}" data-value="${esc(value)}" aria-selected="${selected}">${html}</div>`,
      )
      .join('');
}

function calendarHtml(field: HTMLInputElement, current: IsoDate, month: IsoMonth) {
  const [year, number] = month.split('-').map(Number) as [number, number];
  const daysInMonth = dayOf(monthEnd(month));
  const leading = new Date(year, number - 1, 1).getDay();
  const cells: IsoDate[] = [];
  for (let day = 1 - leading; day <= daysInMonth || (day - 1 + leading) % 7; day++) {
    cells.push(toIsoDate(new Date(year, number - 1, day)));
  }
  const disabled = (date: IsoDate) => (field.min && date < field.min ? ' disabled' : '');
  const dayButton = (date: IsoDate) => {
    const classes = [
      monthOf(date) === month ? '' : 'out',
      date === clock.today ? 'now' : '',
      date === current ? 'at' : '',
    ];
    return `<button type="button" tabindex="-1" data-d="${date}" id="dd-${date}" class="${classes.filter(Boolean).join(' ')}" aria-label="${longDate(date)}" aria-pressed="${date === field.value}"${disabled(date)}>${dayOf(date)}</button>`;
  };
  const arrow = (step: number, label: string, sign: string) =>
    `<button type="button" data-cm="${step}" tabindex="-1" aria-label="${label}">${sign}</button>`;
  const weekdays = [...'SMTWTFS'].map((d) => `<span aria-hidden="true">${d}</span>`).join('');
  return `<div class="ch">${arrow(-1, 'Previous month', '‹')}<b aria-live="polite">${MONTHS[number - 1]} ${year}</b>${arrow(1, 'Next month', '›')}</div>
    <div class="cg">${weekdays}${cells.map(dayButton).join('')}</div>
    <div class="cf"><button type="button" tabindex="-1" data-d="${clock.today}"${disabled(clock.today)}>Today</button>${'optional' in field.dataset ? '<button type="button" tabindex="-1" data-d="">No date</button>' : ''}</div>`;
}

function highlight(index: number) {
  if (!open || open.kind === 'calendar') {
    return;
  }
  open.index = index;
  items().forEach((item, i) => {
    item.classList.toggle('at', i === index);
    if (i === index) {
      item.scrollIntoView({ block: 'nearest' });
      open!.field.setAttribute('aria-activedescendant', item.id);
    }
  });
}
function goToDate(date: IsoDate) {
  if (open?.kind !== 'calendar') {
    return;
  }
  const { min } = open.field as HTMLInputElement;
  open.date = min && date < min ? min : date;
  open.month = monthOf(open.date);
  draw();
}

function choose(change: (field: Field) => void) {
  const field = open?.field;
  closePicker();
  if (!field) {
    return;
  }
  const before = isSelect(field) ? field.selectedIndex : field.value;
  change(field);
  if (before === (isSelect(field) ? field.selectedIndex : field.value)) {
    return;
  }
  isChoosing = true;
  for (const type of ['input', 'change']) {
    field.dispatchEvent(new Event(type, { bubbles: true }));
  }
  isChoosing = false;
}
const chooseDate = (date: IsoDate) =>
  choose((field) => {
    field.value = date;
  });
function chooseItem(index: number) {
  const value = items()[index]?.dataset.value ?? '';
  choose((field) => {
    if (isSelect(field)) {
      field.selectedIndex = index;
    } else {
      field.value = value;
    }
  });
}

/* Keyboard: the same keys as the browser's own controls. */
function onKey(event: KeyboardEvent) {
  const { key, target } = event;
  if (event.defaultPrevented || !(target instanceof Element)) {
    return;
  }
  const take = () => {
    event.preventDefault();
    event.stopPropagation();
  };
  if (!open) {
    if (target.matches(PICKABLE)) {
      const field = target as Field;
      const opens =
        key === ' ' ||
        key === 'F4' ||
        (isSelect(field) && key === 'Enter') ||
        (event.altKey && (key === 'ArrowDown' || key === 'ArrowUp'));
      if (opens) {
        take();
        openPicker(field, kindOf(field));
      }
    }
    return;
  }
  if (key === 'Tab') {
    return closePicker();
  }
  if (key === 'Escape') {
    take();
    return closePicker();
  }
  if (open.kind === 'calendar') {
    onCalendarKey(open.date, key, take);
  } else {
    onListKey(open.kind, open.index, key, take);
  }
}
const DAY_KEYS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
function onCalendarKey(date: IsoDate, key: string, take: () => void) {
  if (DAY_KEYS[key]) {
    take();
    goToDate(addDays(date, DAY_KEYS[key]));
  } else if (key === 'PageUp' || key === 'PageDown') {
    take();
    const month = addMonths(monthOf(date), key === 'PageUp' ? -1 : 1);
    const sameDay = month + date.slice(7);
    const lastDay = monthEnd(month);
    goToDate(sameDay < lastDay ? sameDay : lastDay);
  } else if (key === 'Enter' || key === ' ') {
    take();
    chooseDate(date);
  }
}
function onListKey(kind: 'list' | 'suggestions', index: number, key: string, take: () => void) {
  const last = items().length - 1;
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    take();
    highlight(clamp(index + (key === 'ArrowDown' ? 1 : -1), 0, last));
  } else if (key === 'Enter') {
    if (index < 0) {
      return closePicker();
    }
    take();
    chooseItem(index);
  } else if (kind === 'list') {
    take();
    if (key === ' ') {
      chooseItem(index);
    } else if (key === 'Home') {
      highlight(0);
    } else if (key === 'End') {
      highlight(last);
    } else if (key.length === 1) {
      findByTyping(key);
    }
  }
}
function findByTyping(key: string) {
  const now = Date.now();
  typed = { text: now - typed.at > TYPING_PAUSE_MS ? key : typed.text + key, at: now };
  const field = open?.field;
  // the options themselves, which have no icon in front of their name
  const names = field instanceof HTMLSelectElement ? [...field.options] : items();
  const index = names.findIndex((o) => o.textContent.toLowerCase().startsWith(typed.text.toLowerCase()));
  if (index >= 0) {
    highlight(index);
  }
}

/** On touch the controls do not take taps themselves, so find the one under the finger. */
function fieldUnderTap(event: MouseEvent): Field | null {
  const target = event.target as Element;
  const label = target.closest('label');
  if (label) {
    return label.control?.matches(PICKABLE) ? (label.control as Field) : null;
  }
  const isUnder = (field: Element) => {
    const box = field.getBoundingClientRect();
    return (
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom
    );
  };
  return [...target.querySelectorAll<Field>(PICKABLE)].find(isUnder) ?? null;
}

function onPointerDown(event: Event) {
  swallowTap = false;
  const target = event.target as Node;
  if (open && !popup.contains(target) && target !== open.field) {
    swallowTap = isSheet();
    closePicker();
  }
}
function onMouseDown(event: MouseEvent) {
  if (touchScreen.matches || event.button) {
    return;
  }
  const field = closestIn(event, PICKABLE) as Field | null;
  if (!field) {
    return;
  }
  const wasOpen = open?.field === field;
  if (isSelect(field)) {
    event.preventDefault();
    field.focus();
    if (wasOpen) {
      closePicker();
    } else {
      openPicker(field, 'list');
    }
  } else if (!wasOpen) {
    openPicker(field, 'calendar');
  }
}
function onClick(event: MouseEvent) {
  const target = event.target as Element;
  if (swallowTap) {
    swallowTap = false;
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if (!touchScreen.matches) {
    if (target.matches('input[type=date]')) {
      event.preventDefault();
    }
    return;
  }
  const field = popup.contains(target) ? null : fieldUnderTap(event);
  if (field) {
    event.preventDefault();
    event.stopPropagation();
    openPicker(field, kindOf(field));
  }
}
function onInput(event: Event) {
  const field = event.target as HTMLInputElement;
  if (isChoosing) {
    return;
  }
  if (field.dataset?.list) {
    showSuggestions(field);
  } else if (field === open?.field && open.kind === 'calendar' && field.value) {
    goToDate(field.value);
  }
}
function onPopupClick(event: Event) {
  const month = closestIn(event, '[data-cm]');
  const day = closestIn(event, '[data-d]');
  const item = closestIn(event, '[data-i]');
  if (month && open?.kind === 'calendar') {
    open.month = addMonths(open.month, Number(month.dataset.cm));
    draw();
  } else if (day) {
    chooseDate(day.dataset.d!);
  } else if (item) {
    chooseItem(Number(item.dataset.i));
  }
}

export function initPicker() {
  popup.id = 'dd';
  popup.setAttribute('popover', 'manual');
  popup.addEventListener('mousedown', (e) => e.preventDefault());
  popup.addEventListener('click', onPopupClick);
  popup.addEventListener('mousemove', (event) => {
    const item = closestIn(event, '[data-i]');
    if (item && open && open.kind !== 'calendar' && Number(item.dataset.i) !== open.index) {
      highlight(Number(item.dataset.i));
    }
  });

  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener(
    'mousedown',
    (event) => {
      // or the window behind would take it as a tap outside itself
      if (swallowTap) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    true,
  );
  document.addEventListener('mousedown', onMouseDown);
  document.addEventListener('click', onClick, true);
  document.addEventListener('input', onInput);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('focusout', (event) => {
    if (event.target === open?.field && !isSheet()) {
      closePicker();
    }
  });
  addEventListener('resize', () => {
    if (open?.kind !== 'suggestions') {
      closePicker();
    }
  });
  document.addEventListener(
    'scroll',
    (event) => {
      // only if the box itself moved, not the page behind a window
      const isOutside = open && !popup.contains(event.target as Node) && !isSheet();
      if (isOutside && Math.abs(open!.field.getBoundingClientRect().top - open!.top) > 1) {
        closePicker();
      }
    },
    true,
  );
  onLockScreen(closePicker);
}
