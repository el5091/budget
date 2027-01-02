/* The × in the corner of every window. It does what Cancel or Close does there, so a window has one way to be left
   without saving, and passwords are emptied the same way. */
import { $$ } from '../lib/dom.ts';

/** Windows with a way out of their own: full screen, or already a ×. */
const OWN = '#yr, #su, #add';

export function initWindows() {
  for (const dialog of $$<HTMLDialogElement>(`dialog:not(${OWN})`)) {
    const cancel = dialog.querySelector<HTMLButtonElement>('[data-cancel]');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'x wx';
    button.setAttribute('aria-label', 'Close');
    button.textContent = '×';
    button.addEventListener('click', () => (cancel ? cancel.click() : dialog.close()));
    dialog.append(button); // last, so that opening a window still puts the cursor in its first box
  }
}
