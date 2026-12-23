import { $, esc, find, hidePopover, showPopover } from '../lib/dom.ts';
import { onLockScreen } from './lockScreen.ts';

const SHOWN_MS = 5000;
let timer: ReturnType<typeof setTimeout> | undefined;

/** A short message at the bottom, with Undo when there is something to undo. */
export function toast(message: string, undo?: () => unknown) {
  const box = $('#toast');
  box.innerHTML = `<span>${esc(message)}</span>${undo ? '<button id="undo">Undo</button>' : ''}`;
  hidePopover(box);
  showPopover(box); // again, so it sits above a window opened since
  box.classList.add('show');
  find('#undo')?.addEventListener('click', () => {
    void undo!();
    box.classList.remove('show');
  });
  clearTimeout(timer);
  timer = setTimeout(() => box.classList.remove('show'), SHOWN_MS);
}

export function initToast() {
  onLockScreen(() => {
    const box = $('#toast');
    box.classList.remove('show');
    box.textContent = '';
  });
}
