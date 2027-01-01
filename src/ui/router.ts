/* One tab at a time. The address (#/plan) remembers which, so Back works. */
import { LAST_USER } from '../app/account.ts';
import { readLookCopy } from '../app/look.ts';
import { readLocalJson } from '../lib/deviceStorage.ts';
import { $, $$ } from '../lib/dom.ts';
import { isStartPage } from '../model/look.ts';
import { openStock } from '../state/screen.ts';
import type { User } from '../sync/remote.ts';
import { drawInvestments } from './investments.ts';
import { drawStock } from './stockPage.ts';

const HOME = 'overview';
/** Views about now, not about a month. */
const WITHOUT_MONTH = ['me', 'invest', 'stock'];
/** Pages without a tab of their own light up the one they belong to. */
const TAB_OF: Record<string, string> = { stock: 'invest' };

export const goTo = (view: string) => {
  location.hash = `#/${view}`;
};

/** Shows one part of a tab, by the id of its section, and hides the others beside it. */
export function showPart(id: string) {
  const chosen = $(`.parts button[data-s=${id}]`);
  for (const button of chosen.parentElement!.querySelectorAll<HTMLElement>('button')) {
    button.setAttribute('aria-pressed', String(button === chosen));
    $(`#${button.dataset.s}`).hidden = button !== chosen;
  }
}

export function showCurrentView() {
  const views = $$('[data-v]');
  const asked = location.hash.slice(2);
  const isStockLost = asked === 'stock' && !openStock.symbol; // after a reload
  if (isStockLost) {
    history.replaceState(null, '', '#/invest');
  }
  const wanted = isStockLost ? 'invest' : asked;
  const view = views.some((v) => v.dataset.v === wanted) ? wanted : HOME;
  for (const element of views) {
    element.hidden = element.dataset.v !== view;
  }
  for (const link of $$('[data-go]')) {
    if (link.dataset.go === (TAB_OF[view] ?? view)) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  }
  $('#mon').hidden = WITHOUT_MONTH.includes(view);
  if (view === 'invest') {
    drawInvestments(); // the chart needs to know how wide it is
  }
  if (view === 'stock') {
    drawStock();
  }
  scrollTo(0, 0);
  viewListeners.forEach((listener) => listener());
}

/** Where the app opens, unless the address already says. It replaces the address, so Back does not end up there. */
function startAt(view: string | undefined) {
  if (isStartPage(view) && view !== HOME) {
    history.replaceState(null, '', `#/${view}`);
    return true;
  }
  return false;
}
const isAnywhere = () => location.hash.length < 2;
/** On a new device the choice is only known once the budget is open. Too late after the first tap. */
let waitsForStart = false;
export function startPageKnown(view: string | undefined) {
  if (waitsForStart && isAnywhere() && !document.querySelector('dialog[open]') && startAt(view)) {
    showCurrentView();
  }
  waitsForStart = false;
}

const viewListeners: (() => void)[] = [];
/** Runs after another tab was opened. */
export const onViewChange = (listener: () => void) => viewListeners.push(listener);

export function initRouter() {
  if (isAnywhere()) {
    waitsForStart = !startAt(readLookCopy(readLocalJson<User>(LAST_USER)?.uid).start);
  }
  addEventListener('hashchange', showCurrentView);
  for (const button of $$('.parts button')) {
    button.addEventListener('click', () => showPart(button.dataset.s!));
  }
}
