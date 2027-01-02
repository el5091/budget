/* Overview as cards: puts them in the order and width someone chose, and tells when something there needs an answer.
   The pieces themselves are drawn by their own files; they are moved as they are, never copied. */
import { countQuestions } from '../app/repeating.ts';
import { $, $$, $dialog, closest, setHtml } from '../lib/dom.ts';
import { plural } from '../lib/format.ts';
import {
  COLUMNS,
  NUMBER_PARTS,
  arrange,
  keyOf,
  kindOf,
  narrowWidth,
  partsShown,
  savedCards,
  shownCards,
  standardCards,
} from '../model/dashboard.ts';
import type { DashCard } from '../model/types.ts';
import { isLoaded } from '../state/records.ts';
import { session } from '../state/session.ts';
import { cardBody, drawCardCharts } from './dashCards.ts';
import { addGoal } from './goals.ts';
import { showPart } from './parts.ts';
import { goTo, onViewChange } from './router.ts';

/** The cards being arranged; null outside edit mode. Until Done they are only here. */
let draft: DashCard[] | null = null;
export const draftCards = () => draft;
export const setDraft = (cards: DashCard[] | null) => {
  draft = cards;
};

const fixed = new Map<string, HTMLElement>();
const added = new Map<string, HTMLElement>();
export const elementOf = (key: string) => fixed.get(key) ?? added.get(key);

/** The element of an added card, made when it is first needed. */
function addedElement(card: DashCard) {
  const key = keyOf(card);
  let element = added.get(key);
  if (!element) {
    element = document.createElement('section');
    element.className = `dc${kindOf(card)!.isSmall ? ' mini' : ''}`;
    element.dataset.dc = key;
    element.append(document.createElement('div'));
    added.set(key, element);
  }
  return element;
}
const bodyOf = (element: HTMLElement) => element.lastElementChild as HTMLElement;

/** Whether one of the app's own cards has nothing to say right now. */
function isEmpty(element: HTMLElement) {
  const { dc } = element.dataset;
  if (dc === 'attention') {
    return !countWaiting();
  }
  if (dc === 'numbers') {
    return $$('#dash .hero [data-n]').every((part) => part.hidden || part.classList.contains('off'));
  }
  if (dc === 'flow') {
    return !$('#ske').hidden;
  }
  return dc === 'upcoming' ? $('#up').hidden : !!element.querySelector('[data-empty]');
}
/** How many things on Overview wait for an answer or a look. */
const countWaiting = () =>
  (session.key && isLoaded() ? countQuestions() : 0) + ($('#al-l').hidden ? 0 : $('#al-l').childElementCount);

function drawNumberParts(cards: DashCard[]) {
  const card = cards.find((c) => c.c === 'numbers');
  const shown = card ? partsShown(card) : Object.keys(NUMBER_PARTS);
  for (const part of $$('#dash .hero [data-n]')) {
    part.classList.toggle('off', !shown.includes(part.dataset.n!));
  }
  const hasAny = (...parts: string[]) =>
    parts.some((part) => shown.includes(part) && !$(`#dash .hero [data-n=${part}]`).hidden);
  $('.hero').classList.toggle('no-safe', !shown.includes('safe'));
  $('.kg').classList.toggle('off', !hasAny('net', 'spent', 'left', 'rate'));
  $('.kg').classList.toggle('alone', !hasAny('safe', 'worth'));
}

const isTyping = () => {
  const active = document.activeElement;
  return !!active && $('#dash').contains(active) && active.matches('input,select,textarea') && !draft;
};
let mustMove = false;
/** Moves only what is not in its place yet, so nothing else loses focus. */
function putInOrder(elements: HTMLElement[]) {
  const dash = $('#dash');
  const isOrdered = elements.every((element, i) => dash.children[i] === element);
  mustMove = !isOrdered && isTyping();
  if (isOrdered || mustMove) {
    // a new card still has to be somewhere
    elements.filter((element) => !element.isConnected).forEach((element) => dash.append(element));
    return;
  }
  const focused = document.activeElement;
  elements.forEach((element, i) => {
    if (dash.children[i] !== element) {
      dash.insertBefore(element, dash.children[i] ?? null);
    }
  });
  if (focused instanceof HTMLElement && focused !== document.activeElement && dash.contains(focused)) {
    focused.focus({ preventScroll: true });
  }
}

/** Widths for both kinds of screen; rows of only small cards stand closer together. */
function setWidths(cards: DashCard[]) {
  const sizes = {
    w: arrange(
      cards.map((card) => card.w ?? COLUMNS.wide),
      COLUMNS.wide,
    ),
    n: arrange(cards.map(narrowWidth), COLUMNS.narrow),
  };
  for (const name of ['w', 'n'] as const) {
    const placed = sizes[name];
    const isSmallRow = (row: number) =>
      row >= 0 && cards.every((card, i) => placed[i]!.row !== row || !!kindOf(card)!.isSmall);
    cards.forEach((card, i) => {
      const { span, row } = placed[i]!;
      const { style, classList } = elementOf(keyOf(card))!;
      style.setProperty(`--${name}`, String(span));
      classList.toggle(`near-${name}`, isSmallRow(row) && isSmallRow(row - 1));
    });
  }
}

export function drawDashboard() {
  drawAttention();
  const isOpen = !!session.key && isLoaded();
  $('#de-go').hidden = !isOpen || !!draft;
  if (isOpen && $('[data-v=overview]').hidden) {
    return; // drawn when someone goes there
  }
  const all = isOpen ? (draft ?? savedCards()) : standardCards();
  const cards = shownCards(all);
  drawNumberParts(all);

  const visible: DashCard[] = [];
  const shown = new Set<HTMLElement>();
  for (const card of cards) {
    const own = fixed.get(card.c);
    const element = own ?? addedElement(card);
    shown.add(element);
    if (!own) {
      setHtml(bodyOf(element), cardBody(card, all).html);
    }
    const hasNothing = own ? isEmpty(own) : !bodyOf(element).innerHTML;
    element.hidden = hasNothing && !draft;
    if (!element.hidden) {
      visible.push(card);
    }
  }
  for (const [key, element] of added) {
    if (!shown.has(element)) {
      element.remove();
      added.delete(key);
    }
  }
  const hidden = [...fixed.values()].filter((element) => !shown.has(element));
  hidden.forEach((element) => (element.hidden = true));

  // offers stand right under the numbers, wherever those are; without them they can wait until the end
  const numbers = fixed.get('numbers')!;
  const offers = $('#ofr');
  const hasNumbers = !numbers.hidden && !draft;
  if (hasNumbers && offers.parentElement !== numbers) {
    numbers.append(offers);
  }
  putInOrder([...shown, ...(hasNumbers ? [] : [offers]), ...hidden]);
  setWidths(visible);
  drawCardCharts();
  drawJump();
}

/** The dot on the Overview tab, for someone who is on another page. */
function drawAttention() {
  const count = countWaiting();
  const text = `${count} ${plural(count, 'thing')} ${plural(count, 'needs', 'need')} you`;
  $('#nv-at').hidden = !count || !$('[data-v=overview]').hidden;
  $('#nv-at span').textContent = count ? text : '';
  $('#at-j').textContent = count ? `${text}: see below` : '';
}
/** A line on top that leads to the warnings when they are further down than the first screen. */
function drawJump() {
  const jump = $('#at-j');
  jump.hidden = true;
  const warnings = fixed.get('attention')!;
  if (!draft && jump.textContent && !warnings.hidden) {
    jump.hidden = warnings.getBoundingClientRect().top + scrollY < innerHeight;
  }
}

const PAGES: Record<string, { view: string; part?: string }> = {
  accounts: { view: 'accounts' },
  invest: { view: 'invest', part: 'iv-own' },
  plan: { view: 'plan', part: 'month' },
  month: { view: 'plan', part: 'month' },
  goals: { view: 'plan', part: 'goals' },
  trends: { view: 'plan', part: 'trends' },
};
function open(target: string) {
  if (target === 'safe') {
    $dialog('#sf').showModal();
  } else if (target === 'new-goal') {
    addGoal();
  } else if (PAGES[target]) {
    const { view, part } = PAGES[target];
    if (part) {
      showPart(part);
    }
    goTo(view);
  }
}

export function initDashboard() {
  for (const element of $$('#dash > [data-dc]')) {
    fixed.set(element.dataset.dc!, element);
  }
  $('#dash').addEventListener('click', (event) => {
    const target = closest(event, '[data-to]')?.dataset.to;
    if (target) {
      open(target);
    }
  });
  $('#dash').addEventListener('focusout', () => {
    if (mustMove) {
      setTimeout(drawDashboard, 0);
    }
  });
  $('#at-j').addEventListener('click', () => {
    const warnings = fixed.get('attention')!;
    warnings.scrollIntoView({ block: 'center' });
    [...warnings.querySelectorAll<HTMLElement>('button,input')]
      .find((element) => element.getClientRects().length)
      ?.focus({ preventScroll: true });
  });
  onViewChange(drawDashboard);
  let width = 0;
  new ResizeObserver(([entry]) => {
    if (entry && entry.contentRect.width !== width) {
      ({ width } = entry.contentRect);
      drawCardCharts();
      drawJump();
    }
  }).observe($('#dash'));
}
