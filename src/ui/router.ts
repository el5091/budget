/* One tab at a time. The address (#/plan) remembers which, so Back works. */
import { $, $$ } from '../lib/dom.ts';
import { drawInvestments } from './investments.ts';
import { openStock } from '../state/screen.ts';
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
}

export function initRouter() {
  addEventListener('hashchange', showCurrentView);
  for (const button of $$('.parts button')) {
    button.addEventListener('click', () => showPart(button.dataset.s!));
  }
}
