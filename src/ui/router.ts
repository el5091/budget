import { $ } from '../lib/dom.ts';
import { drawInvestments } from './investments.ts';

/* views — one tab at a time; the address (#/plan) remembers which, so Back works */
export const VIEWS = ['overview', 'activity', 'plan', 'invest', 'accounts', 'me'];

export function showCurrentView() {
  const v = location.hash.slice(2),
    n = VIEWS.includes(v) ? v : 'overview';
  for (const e of document.querySelectorAll('[data-v]')) e.hidden = e.dataset.v !== n;
  for (const e of document.querySelectorAll('[data-go]'))
    if (e.dataset.go === n) e.setAttribute('aria-current', 'page');
    else e.removeAttribute('aria-current');
  $('#mon').hidden = n === 'me' || n === 'invest';
  if (n === 'invest') drawInvestments();
  scrollTo(0, 0);
}

export function showList(s) {
  for (const b of document.querySelectorAll('#av button')) {
    b.setAttribute('aria-pressed', b.dataset.s === s);
    $('#' + b.dataset.s).hidden = b.dataset.s !== s;
  }
}

export function initRouter() {
  addEventListener('hashchange', showCurrentView);
  $('#av').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) showList(b.dataset.s);
  };
}
