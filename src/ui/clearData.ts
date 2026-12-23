import { $ } from '../lib/dom.ts';
import { deleteRecord, records } from '../state/records.ts';
import { toast } from './toast.ts';

export let clearArmedAt = 0;

export function initClearData() {
  $('#clear').onclick = async () => {
    if (Date.now() - clearArmedAt > 4000) {
      clearArmedAt = Date.now();
      $('#clear').textContent = 'Tap again to erase everything';
      setTimeout(() => ($('#clear').textContent = 'Clear all data'), 4000);
      return;
    }
    clearArmedAt = 0;
    $('#clear').textContent = 'Clear all data';
    for (const k of ['rec', 'exp', 'pay', 'owed', 'hold', 'mkt', 'acct'])
      for (const o of [...records[k]]) await deleteRecord(k, o.id, false);
    toast('All entries cleared');
  };
}
