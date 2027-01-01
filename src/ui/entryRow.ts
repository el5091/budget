/* Pieces of the entry tables. data-ed opens the edit window and data-del deletes; see rowActions.ts. */
import { esc } from '../lib/dom.ts';
import { shortDate, yearOf } from '../lib/dates.ts';
import { partsOf } from '../model/sharedCosts.ts';
import type { Collection, Saved } from '../model/types.ts';
import { deleteRecord, saveRecord } from '../state/records.ts';
import { toast } from './toast.ts';

export const refTo = (collection: Collection, record: Saved) => `${collection}:${esc(record.id)}`;
export const deleteCell = (ref: string) =>
  `<td class="r z"><button class="x" data-del="${ref}" aria-label="Delete">×</button></td><td class="br"></td>`;
export const dateCell = (entry: { date: string; rec?: string }, showsYear = false) =>
  `<td class="m">${shortDate(entry.date)}${showsYear ? `, ${yearOf(entry.date)}` : ''}${entry.rec ? ' ↻' : ''}</td>`;
export const emptyRow = (columns: number, text: string) =>
  `<tr><td colspan="${columns}" class="mute">${text}</td></tr>`;

/** Deletes an entry and offers to put it back. */
export function deleteWithUndo(collection: Collection, id: string) {
  const old = deleteRecord(collection, id);
  if (old) {
    const keepsIous = collection === 'exp' && partsOf(id).some((o) => !o.paid);
    toast(keepsIous ? 'Deleted. What others owe you for it stays.' : 'Deleted', () =>
      saveRecord(collection, old),
    );
  }
}
