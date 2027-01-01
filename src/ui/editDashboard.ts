/* Edit my dashboard: move, resize, hide, add. Works on a draft that only Done saves. Every move can be made by
   dragging, with the arrow buttons, or from the keyboard. */
import { $, $button, $dialog, closest, esc, setHtml } from '../lib/dom.ts';
import {
  DASH_ID,
  MAX_CARDS,
  NUMBER_PARTS,
  STARTS,
  WIDTHS,
  COLUMNS,
  addCard,
  arrange,
  changeCard,
  isChanged,
  isFull,
  isOnDash,
  isStandard,
  keyOf,
  kindOf,
  moveCard,
  partsShown,
  removeCard,
  savedCards,
  savedDash,
  shownCards,
  stepCard,
} from '../model/dashboard.ts';
import type { DashCard, DashSettings } from '../model/types.ts';
import { deleteRecord, saveRecord } from '../state/records.ts';
import { cardBody, offeredCards } from './dashCards.ts';
import { draftCards, drawDashboard, elementOf, setDraft } from './dashboard.ts';
import { onLockScreen } from './lockScreen.ts';
import { goTo, showCurrentView } from './router.ts';
import { toast } from './toast.ts';

/** The card whose options are open, what the draft started from, and the card picked up with the keyboard. */
let openOptions = '';
let started: DashCard[] = [];
let picked: { key: string; before: DashCard[] } | null = null;

const keysShown = (cards: DashCard[]) => shownCards(cards).map(keyOf);
function nameOf(card: DashCard) {
  const kind = kindOf(card)!;
  if (kind.isStandard) {
    return kind.name;
  }
  const { name } = cardBody(card, draftCards() ?? []);
  return ['goal', 'account', 'category', 'watchlist'].includes(card.c) && name !== kind.name
    ? `${kind.name}: ${name}`
    : name;
}
const nameByKey = (key: string) => {
  const card = draftCards()?.find((c) => keyOf(c) === key);
  return card ? nameOf(card) : '';
};
const say = (text: string) => {
  $('#de-s').textContent = text;
};
const sayPlace = (key: string) => {
  const keys = keysShown(draftCards()!);
  say(`${nameByKey(key)}, place ${keys.indexOf(key) + 1} of ${keys.length}`);
};

/* What is drawn */

const GRIP =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/></svg>';

function optionsHtml(card: DashCard) {
  const kind = kindOf(card)!;
  const widths = kind.widths
    .map((w) => `<button type="button" data-w="${w}" aria-pressed="${w === card.w}">${WIDTHS[w]}</button>`)
    .join('');
  const shown = partsShown(card);
  const parts =
    card.c === 'numbers'
      ? `<div class="dcp" role="group" aria-label="What to show">${Object.entries(NUMBER_PARTS)
          .map(
            ([part, name]) =>
              `<label class="ck"><input type="checkbox" data-part="${part}"${shown.includes(part) ? ' checked' : ''}${shown.length === 1 && shown.includes(part) ? ' disabled' : ''}><span>${name}</span></label>`,
          )
          .join('')}</div>`
      : '';
  const removal = kind.staysShown
    ? '<p class="mute">Warnings can move, but not be hidden. Without any, this takes no space.</p>'
    : `<button type="button" data-e="${kind.isStandard ? 'hide' : 'remove'}">${kind.isStandard ? 'Hide' : 'Remove'}</button>`;
  return `<div class="dco"><p>Width on a computer</p><div class="rng" role="group" aria-label="Width on a computer">${widths}</div>${parts}${removal}</div>`;
}
function barHtml(card: DashCard, place: number, count: number) {
  const key = keyOf(card);
  const name = esc(nameOf(card));
  const { isGone, html } = kindOf(card)!.isStandard
    ? { isGone: false, html: 'x' }
    : cardBody(card, draftCards()!);
  const isPicked = picked?.key === key;
  const isOpen = openOptions === key;
  const note = isGone
    ? `<p class="dcn">This ${kindOf(card)!.name.toLowerCase()} was deleted. <button type="button" class="sg" data-e="remove">Remove</button></p>`
    : html
      ? ''
      : '<p class="dcn mute">Shows only in the current month.</p>';
  return `<div class="dcb"><button type="button" class="dh" data-e="grab" aria-pressed="${isPicked}" aria-label="Move ${name}. Press Enter, then the arrow keys.">${GRIP}</button><b>${name}</b><button type="button" data-e="up" aria-label="Move ${name} earlier"${place ? '' : ' aria-disabled="true"'}>↑</button><button type="button" data-e="down" aria-label="Move ${name} later"${place < count - 1 ? '' : ' aria-disabled="true"'}>↓</button><button type="button" data-e="options" aria-expanded="${isOpen}" aria-label="Options for ${name}">⋯</button></div>${note}${isOpen ? optionsHtml(card) : ''}`;
}

/** Puts the controls on every card, or takes them off. What is under them cannot be used meanwhile. */
function drawControls() {
  const cards = draftCards();
  const isEditing = !!cards;
  $('#dash').classList.toggle('editing', isEditing);
  for (const selector of ['#de-h', '#de-b']) {
    $(selector).hidden = !isEditing;
  }
  $('#ofr').inert = isEditing;
  for (const element of $('#dash').querySelectorAll<HTMLElement>(':scope > .dc')) {
    for (const child of element.children) {
      if (!child.classList.contains('dce') && child instanceof HTMLElement) {
        child.inert = isEditing;
      }
    }
    if (!isEditing) {
      element.querySelector('.dce')?.remove();
    }
  }
  const shown = shownCards(cards ?? []);
  shown.forEach((card, i) => {
    const element = elementOf(keyOf(card))!;
    let controls = element.querySelector(':scope > .dce');
    if (!controls) {
      controls = document.createElement('div');
      controls.className = 'dce';
      element.prepend(controls);
    }
    setHtml(controls, barHtml(card, i, shown.length));
    element.classList.toggle('picked', picked?.key === keyOf(card));
  });
  const hidden = (cards ?? []).filter((card) => kindOf(card) && !isOnDash(card));
  $('#de-off').hidden = !hidden.length;
  setHtml(
    $('#de-off'),
    hidden.length
      ? `<h3>Hidden</h3>${hidden.map((card) => `<div><span>${esc(nameOf(card))}</span><button type="button" data-show="${esc(keyOf(card))}" aria-label="Show ${esc(nameOf(card))}">Show</button></div>`).join('')}`
      : '',
  );
}

/** Draws the dashboard and, in edit mode, the controls. Everything that changes either calls this. */
export function drawOverviewCards() {
  drawDashboard();
  if (draftCards() || $('#dash').classList.contains('editing')) {
    drawControls();
  }
}

/** Redrawing replaces buttons, so the one in use is found again by what it does. */
function change(cards: DashCard[], focus?: { key: string; selector: string }) {
  setDraft(cards);
  drawOverviewCards();
  if (focus) {
    elementOf(focus.key)
      ?.querySelector<HTMLElement>(`:scope > .dce ${focus.selector}`)
      ?.focus({ preventScroll: true });
    elementOf(focus.key)?.scrollIntoView({ block: 'nearest' });
  }
}

/* In and out of edit mode */

export function startEditing() {
  goTo('overview');
  showCurrentView();
  if (!draftCards()) {
    started = savedCards();
    setDraft(started);
  }
  drawOverviewCards();
  scrollTo(0, 0);
  $('#de-h h2').focus({ preventScroll: true });
}
function stopEditing() {
  openOptions = '';
  picked = null;
  endDrag(false);
  setDraft(null);
  say('');
  drawOverviewCards();
}

const put = (settings: DashSettings | undefined) => {
  if (settings) {
    return saveRecord('cfg', settings);
  }
  deleteRecord('cfg', DASH_ID);
  return Promise.resolve();
};
/** Saves a list; the standard one is not saved at all, so it can still get better. */
function save(cards: DashCard[], message: string) {
  const before = savedDash();
  void put(isStandard(cards) ? undefined : { ...before, id: DASH_ID, cards });
  toast(message, () => put(before));
}
function finish() {
  const cards = draftCards()!;
  const mustSave = isChanged(cards, started);
  stopEditing();
  if (mustSave) {
    save(cards, 'Dashboard saved');
  }
  $('#de-go').focus({ preventScroll: true });
  scrollTo(0, 0);
}
function cancel() {
  stopEditing();
  $('#de-go').focus({ preventScroll: true });
  scrollTo(0, 0);
}

/* Buttons */

function act(action: string, key: string) {
  const cards = draftCards()!;
  const button = { key, selector: `[data-e=${action}]` };
  picked = null;
  switch (action) {
    case 'up':
    case 'down':
      change(stepCard(cards, key, action === 'up' ? -1 : 1), button);
      sayPlace(key);
      break;
    case 'options':
      openOptions = openOptions === key ? '' : key;
      change(cards, button);
      break;
    case 'hide':
    case 'remove': {
      const name = nameByKey(key);
      const keys = keysShown(cards);
      const next = keys[keys.indexOf(key) + 1] ?? keys[keys.indexOf(key) - 1] ?? '';
      openOptions = '';
      change(
        action === 'hide'
          ? changeCard(cards, key, (card) => ({ ...card, off: true }))
          : removeCard(cards, key),
        { key: next, selector: '.dh' },
      );
      say(`${name} ${action === 'hide' ? 'hidden' : 'removed'}`);
      break;
    }
  }
}
function togglePart(key: string, part: string) {
  change(
    changeCard(draftCards()!, key, (card) => {
      const shown = partsShown(card);
      const next = Object.keys(NUMBER_PARTS).filter((p) => (p === part) !== shown.includes(p));
      const { show: _, ...rest } = card;
      return next.length === Object.keys(NUMBER_PARTS).length ? rest : { ...rest, show: next };
    }),
    { key, selector: `[data-part=${part}]` },
  );
}

/* From the keyboard: Enter picks up, arrows move, Enter drops, Escape puts it back */

function pickUp(key: string) {
  picked = { key, before: draftCards()! };
  change(draftCards()!, { key, selector: '.dh' });
  say(`${nameByKey(key)} picked up. Arrow keys move it, Enter drops it, Escape puts it back.`);
}
function drop(isKept: boolean) {
  if (!picked) {
    return;
  }
  const { key, before } = picked;
  picked = null;
  change(isKept ? draftCards()! : before, { key, selector: '.dh' });
  const keys = keysShown(draftCards()!);
  say(
    `${nameByKey(key)} ${isKept ? 'dropped' : 'put back'}, place ${keys.indexOf(key) + 1} of ${keys.length}`,
  );
}
const STEPS: Record<string, -1 | 1> = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };
function onKey(event: KeyboardEvent) {
  const handle = closest(event, '.dh');
  const key = handle?.closest<HTMLElement>('.dc')?.dataset.dc;
  if (!key) {
    return;
  }
  const step = STEPS[event.key];
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    if (!event.repeat) {
      const isPicked = picked?.key === key;
      drop(true);
      if (!isPicked) {
        pickUp(key);
      }
    }
  } else if (picked?.key === key && event.key === 'Escape') {
    event.preventDefault();
    drop(false);
  } else if (picked?.key === key && step) {
    event.preventDefault();
    change(stepCard(draftCards()!, key, step), { key, selector: '.dh' });
    sayPlace(key);
  }
}

/* By mouse or finger: the card follows, and a line shows where it will land */

interface Drag {
  key: string;
  element: HTMLElement;
  pointerId: number;
  from: { x: number; y: number };
  at: { x: number; y: number };
  target?: { key: string; isAfter: boolean };
}
let drag: Drag | null = null;
const EDGE = 90;
const SPEED = 14;
/** A card in a list goes above or below another; side by side, left or right of it. */
function findTarget({ key, at }: Drag) {
  const over = document.elementFromPoint(at.x, at.y)?.closest<HTMLElement>('#dash > .dc');
  if (!over || over.dataset.dc === key) {
    return undefined;
  }
  const box = over.getBoundingClientRect();
  const isWide = box.width > $('#dash').clientWidth * 0.7;
  const isAfter = isWide ? at.y > box.top + box.height / 2 : at.x > box.left + box.width / 2;
  return { key: over.dataset.dc!, isAfter, isWide };
}
function clearMarks() {
  for (const element of $('#dash').querySelectorAll('.to-before,.to-after,.to-side')) {
    element.classList.remove('to-before', 'to-after', 'to-side');
  }
}
function followPointer() {
  if (!drag) {
    return;
  }
  const { element, from, at } = drag;
  element.style.transform = `translate(${at.x - from.x}px, ${at.y + scrollY - from.y}px)`;
  const target = findTarget(drag) ?? drag.target;
  clearMarks();
  drag.target = target;
  if (target) {
    const marked = elementOf(target.key);
    marked?.classList.add(target.isAfter ? 'to-after' : 'to-before');
    marked?.classList.toggle('to-side', marked.clientWidth <= $('#dash').clientWidth * 0.7);
  }
}
/** Near the top or bottom of the screen the page moves along. */
function scrollAlong() {
  if (!drag) {
    return;
  }
  const { y } = drag.at;
  const by = y < EDGE ? -SPEED : y > innerHeight - EDGE ? SPEED : 0;
  if (by) {
    scrollBy(0, by);
    followPointer();
  }
  requestAnimationFrame(scrollAlong);
}
function endDrag(isKept: boolean) {
  if (!drag) {
    return;
  }
  const { key, element, target } = drag;
  drag = null;
  element.style.transform = '';
  element.classList.remove('dragged');
  clearMarks();
  if (isKept && target && draftCards()) {
    change(moveCard(draftCards()!, key, target.key, target.isAfter), { key, selector: '.dh' });
    sayPlace(key);
  }
}
function startDrag(event: PointerEvent) {
  const element = closest(event, '.dh')?.closest<HTMLElement>('.dc');
  if (!element || event.button !== 0 || drag) {
    return;
  }
  drop(true);
  // only now: letting go of a card draws its handle again
  element.querySelector('.dh')!.setPointerCapture(event.pointerId);
  const { clientX: x, clientY: y, pointerId } = event;
  drag = { key: element.dataset.dc!, element, pointerId, from: { x, y: y + scrollY }, at: { x, y } };
  element.classList.add('dragged');
  requestAnimationFrame(scrollAlong);
}

/* Adding, and starting over */

function openAdd() {
  const cards = draftCards()!;
  $('#da-l').innerHTML = isFull(cards)
    ? `<p class="mute">${MAX_CARDS} cards is the most. Hide or remove one first.</p>`
    : offeredCards(cards)
        .map(
          (group) =>
            `<h3>${group.title}</h3><div class="dal">${group.cards.map(({ card, name }) => `<button type="button" data-c="${esc(card.c)}"${card.of === undefined ? '' : ` data-of="${esc(card.of)}"`}>${esc(name)}</button>`).join('')}</div>`,
        )
        .join('');
  $dialog('#da').showModal();
}
function add({ c, of }: DOMStringMap) {
  const card: DashCard = { c: c!, ...(of === undefined ? {} : { of }) };
  $dialog('#da').close();
  change(addCard(draftCards()!, card), { key: keyOf(card), selector: '.dh' });
  elementOf(keyOf(card))?.scrollIntoView({ block: 'center' });
  say(`${nameByKey(keyOf(card))} added at the end`);
}

/** A small picture of the layout: its cards as blocks. */
function sketchHtml(cards: DashCard[]) {
  const shown = shownCards(cards).filter((card) => card.c !== 'attention');
  const places = arrange(
    shown.map((card) => card.w!),
    COLUMNS.wide,
  );
  return `<span class="dsk" aria-hidden="true">${places.map(({ span }) => `<i style="grid-column:span ${span}"></i>`).join('')}</span>`;
}
function openStarts() {
  $('#ds-l').innerHTML = STARTS.map(
    ({ key, name, text, cards }) =>
      `<button type="button" data-start="${key}">${sketchHtml(cards())}<span><b>${name}</b><small>${text}</small></span></button>`,
  ).join('');
  $dialog('#ds').showModal();
}
function startFrom(key: string) {
  const start = STARTS.find((s) => s.key === key)!;
  // what only a newer version knows stays in the list
  const unknown = draftCards()!.filter((card) => !kindOf(card));
  openOptions = '';
  $dialog('#ds').close();
  change([...start.cards(), ...unknown]);
  scrollTo(0, 0);
  say(`${start.name} layout. Tap Done to keep it.`);
}

/** In My account, for when a layout makes Overview hard to use. */
export const drawDashSettings = () => {
  $('#lo-dr').hidden = !savedDash();
};

export function initEditDashboard() {
  $('#de-go').addEventListener('click', startEditing);
  $('#lo-de').addEventListener('click', startEditing);
  $('#lo-dr').addEventListener('click', () => {
    const before = savedDash();
    void put(undefined);
    toast('Overview is back to standard', () => put(before));
  });
  $('#de-ok').addEventListener('click', finish);
  $('#de-no').addEventListener('click', cancel);
  $('#de-add').addEventListener('click', openAdd);
  $('#de-st').addEventListener('click', openStarts);
  $button('#da-x').addEventListener('click', () => $dialog('#da').close());
  $button('#ds-x').addEventListener('click', () => $dialog('#ds').close());
  $('#da-l').addEventListener('click', (event) => {
    const button = closest(event, '[data-c]');
    if (button) {
      add(button.dataset);
    }
  });
  $('#ds-l').addEventListener('click', (event) => {
    const key = closest(event, '[data-start]')?.dataset.start;
    if (key) {
      startFrom(key);
    }
  });
  $('#de-off').addEventListener('click', (event) => {
    const key = closest(event, '[data-show]')?.dataset.show;
    if (key && isFull(draftCards()!)) {
      toast(`${MAX_CARDS} cards is the most. Hide or remove one first.`);
    } else if (key) {
      const shown = changeCard(draftCards()!, key, ({ off: _, ...card }) => card);
      change(shown, { key, selector: '.dh' });
      say(`${nameByKey(key)} shown`);
    }
  });

  const dash = $('#dash');
  dash.addEventListener('click', (event) => {
    const control = closest(event, '.dce [data-e],.dce [data-w]');
    const key = control?.closest<HTMLElement>('.dc')?.dataset.dc;
    if (!control || !key || !draftCards()) {
      return;
    }
    const { e, w } = control.dataset;
    if (w) {
      change(
        changeCard(draftCards()!, key, (card) => ({ ...card, w: Number(w) })),
        { key, selector: `[data-w="${w}"]` },
      );
    } else if (e && e !== 'grab' && control.getAttribute('aria-disabled') !== 'true') {
      act(e, key);
    }
  });
  dash.addEventListener('change', (event) => {
    const box = closest(event, '[data-part]');
    const key = box?.closest<HTMLElement>('.dc')?.dataset.dc;
    if (box && key) {
      togglePart(key, box.dataset.part!);
    }
  });
  dash.addEventListener('keydown', onKey);
  dash.addEventListener('pointerdown', startDrag);
  // on the document: a redraw during a drag can take the handle, and the events it was getting, away
  document.addEventListener('pointermove', (event) => {
    if (drag?.pointerId === event.pointerId) {
      drag.at = { x: event.clientX, y: event.clientY };
      followPointer();
    }
  });
  document.addEventListener('pointerup', (event) => {
    if (drag?.pointerId === event.pointerId) {
      endDrag(true);
    }
  });
  document.addEventListener('pointercancel', () => endDrag(false));

  onLockScreen(() => {
    if (draftCards()) {
      stopEditing();
    }
    $('#da-l').innerHTML = $('#ds-l').innerHTML = $('#de-s').textContent = '';
  });
}
