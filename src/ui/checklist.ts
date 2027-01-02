/* What to set up next, on Overview. */
import { recoveryKeyDate } from '../app/recovery.ts';
import { $, $button } from '../lib/dom.ts';
import { isExtra } from '../model/moneyIn.ts';
import { TARGETS_ID } from '../model/targets.ts';
import { isLoaded, records } from '../state/records.ts';
import { session } from '../state/session.ts';
import { hasNoData, saveSetupProgress, setupProgress } from '../state/setupProgress.ts';
import { openAddDialog } from './addDialog.ts';
import { openBackup } from './backup.ts';
import { openRecovery } from './recovery.ts';
import { goTo, showPart } from './router.ts';
import { closeSetupIfOpen, offerSetup, openSetup } from './setup.ts';
import { toast } from './toast.ts';

interface Item {
  key: string;
  text: string;
  isDone: () => boolean;
  open: () => void;
}
/** Done one after the other: Overview only names the next. */
const ITEMS: Item[] = [
  {
    key: 'acct',
    text: 'Add your accounts',
    isDone: () => records.acct.length > 0,
    open: () => (hasNoData() ? openSetup() : openAddDialog('acct')),
  },
  {
    key: 'pay',
    text: 'Set up your paycheck',
    isDone: () =>
      records.pay.some((p) => !isExtra(p)) || records.rec.some((r) => r.kind === 'pay' && !isExtra(r.t)),
    open: () => openAddDialog('pay', { withOptions: true }),
  },
  {
    key: 'plan',
    text: 'Choose your targets',
    isDone: () => records.cfg.some((c) => c.id === TARGETS_ID),
    open: () => {
      showPart('month');
      goTo('plan');
    },
  },
  {
    key: 'exp',
    text: 'Add your first expense',
    isDone: () => records.exp.length > 0,
    open: () => openAddDialog('exp'),
  },
  {
    key: 'rk',
    text: 'Save a recovery key',
    isDone: () => !!recoveryKeyDate(),
    open: openRecovery,
  },
  { key: 'bk', text: 'Save a backup', isDone: () => !!setupProgress().backup, open: openBackup },
];

const nextItem = () => ITEMS.find((item) => !item.isDone());
/** Without these there is not much of a budget yet. The others improve or protect what is there. */
const FIRST = ['acct', 'pay', 'exp'];
export const isStarting = () => ITEMS.some((item) => FIRST.includes(item.key) && !item.isDone());

export function drawChecklist() {
  const progress = setupProgress();
  const isOpen = !!session.key && isLoaded();
  const isEmpty = hasNoData();
  const done = ITEMS.filter((item) => item.isDone()).length;
  const isUseful = isEmpty || (!progress.hide && done < ITEMS.length);
  $('#chk').hidden = !(isOpen && isUseful);
  const next = nextItem();
  $('#chk-go').dataset.chk = next?.key ?? '';
  $('#chk-t').textContent = next ? `Next: ${next.text}` : '';
  $('#chk-n').innerHTML = `${done} of ${ITEMS.length}<span class="vh"> done</span>`;
  $('#chk-hide').hidden = isEmpty;
  $('#empty').classList.toggle('show', isOpen && isEmpty);
  if (!isEmpty || progress.done) {
    closeSetupIfOpen();
  } else if (isOpen) {
    offerSetup();
  }
}

export function initChecklist() {
  $('#chk-go').addEventListener('click', () => nextItem()?.open());
  $button('#chk-hide').addEventListener('click', () => {
    void saveSetupProgress({ hide: true });
    toast('No more steps to set up will be shown', () => saveSetupProgress({ hide: false }));
  });
}
