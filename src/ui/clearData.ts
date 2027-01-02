import { $button, confirmTwice } from '../lib/dom.ts';
import type { Collection } from '../model/types.ts';
import { deleteRecord, records } from '../state/records.ts';
import { saveSetupProgress, setupProgress } from '../state/setupProgress.ts';
import { toast } from './toast.ts';

/** Everything but the settings. Accounts go last, so entries never point at a missing one for long. */
const CLEARED: Collection[] = ['rec', 'exp', 'pay', 'owed', 'hold', 'mkt', 'trade', 'hist', 'goal', 'acct'];

export function initClearData() {
  confirmTwice($button('#clear'), { ask: () => 'Tap again to erase everything' }, () => {
    for (const collection of CLEARED) {
      for (const { id } of [...records[collection]]) {
        deleteRecord(collection, id);
      }
    }
    if (setupProgress().sample) {
      void saveSetupProgress({ sample: 0 });
    }
    toast('All entries cleared');
  });
}
