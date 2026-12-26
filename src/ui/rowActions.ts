/* Taps on entries, wherever they are listed: delete, mark repaid, remind, pause, or open to edit. */
import { closest } from '../lib/dom.ts';
import type { Collection } from '../model/types.ts';
import { openEditDialog } from './editDialog.ts';
import { deleteWithUndo } from './entryRow.ts';
import { markRepaid } from './iouList.ts';
import { openReminder } from './iouReminder.ts';
import { togglePaused } from './repeatingList.ts';

const parseRef = (ref: string) => ref.split(':') as [Collection, string];

export function initRowActions() {
  document.addEventListener('click', (event) => {
    const action = closest(event, '[data-del],[data-rep],[data-rem],[data-tog]');
    if (action) {
      const { del, rep, rem, tog } = action.dataset;
      if (del) {
        deleteWithUndo(...parseRef(del));
      } else if (rep) {
        markRepaid(rep);
      } else if (rem) {
        openReminder(rem);
      } else if (tog) {
        togglePaused(tog);
      }
      return;
    }
    const entry = closest(event, '[data-ed]');
    const hitControl = closest(event, 'button,select,input,a');
    if (entry && (entry.tagName === 'BUTTON' || !hitControl)) {
      openEditDialog(...parseRef(entry.dataset.ed!));
    }
  });
}
