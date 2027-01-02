/* The tabs inside a page, such as This month and Split on Plan. */
import { $, $$, closest } from '../lib/dom.ts';

const groupOf = (id: string) => $(`.parts button[data-s=${id}]`).parentElement!;
/** Groups where a tab was opened on purpose, so nothing else should switch it. */
const chosen = new Set<HTMLElement>();

function show(id: string) {
  for (const button of groupOf(id).querySelectorAll<HTMLElement>('button')) {
    const isShown = button.dataset.s === id;
    button.setAttribute('aria-pressed', String(isShown));
    $(`#${button.dataset.s}`).hidden = !isShown;
  }
}
/** Shows one part of a page, by the id of its section, and hides the others beside it. */
export function showPart(id: string) {
  chosen.add(groupOf(id));
  show(id);
}
/** The same, unless a part was already chosen there. */
export function suggestPart(id: string) {
  if (!chosen.has(groupOf(id))) {
    show(id);
  }
}
export const forgetPart = (id: string) => chosen.delete(groupOf(id));
export const isPartShown = (id: string) => !$(`#${id}`).hidden;

export function initParts() {
  for (const button of $$('.parts button')) {
    button.addEventListener('click', () => showPart(button.dataset.s!));
  }
  // a link to a page can name the part to open there
  document.addEventListener('click', (event) => {
    const part = closest(event, '[data-show-part]')?.dataset.showPart;
    if (part) {
      showPart(part);
    }
  });
}
