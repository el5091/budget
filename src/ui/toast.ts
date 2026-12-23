import { $, esc } from '../lib/dom.ts';

export let toastTimer;

export function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>` + (undo ? '<button id="undo">Undo</button>' : '');
  if (t.showPopover) {
    try {
      t.hidePopover();
    } catch (e) {}
    t.showPopover();
  }
  t.classList.add('show');
  if (undo)
    $('#undo').onclick = () => {
      undo();
      t.classList.remove('show');
    };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 5000);
}
