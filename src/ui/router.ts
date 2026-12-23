/* One tab at a time. The address (#/plan) remembers which, so Back works. */
import { $, $$ } from '../lib/dom.ts';
import { drawInvestments } from './investments.ts';

const HOME = 'overview';
/** Views about now, not about a month. */
const WITHOUT_MONTH = ['me', 'invest'];

export const goTo = (view: string) => {
  location.hash = `#/${view}`;
};

export function showCurrentView() {
  const views = $$('[data-v]');
  const wanted = location.hash.slice(2);
  const view = views.some((v) => v.dataset.v === wanted) ? wanted : HOME;
  for (const element of views) {
    element.hidden = element.dataset.v !== view;
  }
  for (const link of $$('[data-go]')) {
    if (link.dataset.go === view) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  }
  $('#mon').hidden = WITHOUT_MONTH.includes(view);
  if (view === 'invest') {
    drawInvestments(); // the chart needs to know how wide it is
  }
  scrollTo(0, 0);
}

export function initRouter() {
  addEventListener('hashchange', showCurrentView);
  const lists = $$('#av button');
  for (const button of lists) {
    button.addEventListener('click', () => {
      for (const other of lists) {
        other.setAttribute('aria-pressed', String(other === button));
        $(`#${other.dataset.s}`).hidden = other !== button;
      }
    });
  }
}
