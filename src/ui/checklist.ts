/* The starter checklist on Overview. */
import { recoveryKeyDate } from '../app/recovery.ts';
import { $, $button, closest, setHtml } from '../lib/dom.ts';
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
import { startTour } from './tour.ts';

interface Item {
  key: string;
  text: string;
  isDone: () => boolean;
  open: () => void;
}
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
    open: () => openAddDialog('pay'),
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
    text: 'Log your first expense',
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

export function drawChecklist() {
  const progress = setupProgress();
  const isOpen = !!session.key && isLoaded();
  const isEmpty = hasNoData();
  const done = ITEMS.filter((item) => item.isDone()).length;
  const isUseful = isEmpty || (!progress.hide && done < ITEMS.length);
  $('#chk').hidden = !(isOpen && isUseful);
  $('#chk-n').textContent = `${done} of ${ITEMS.length} done`;
  $('#chk-hide').hidden = isEmpty;
  $('#empty').classList.toggle('show', isOpen && isEmpty);
  setHtml(
    $('#chk-l'),
    ITEMS.map(({ key, text, isDone }) => {
      const [mark, note] = isDone() ? ['✓', '<span class="vh"> — done</span>'] : ['', ''];
      return `<button data-chk="${key}"${mark ? ' disabled' : ''}><i aria-hidden="true">${mark}</i><span>${text}${note}</span></button>`;
    }).join(''),
  );
  if (!isEmpty || progress.done) {
    closeSetupIfOpen();
  } else if (isOpen) {
    offerSetup();
  }
}

export function initChecklist() {
  $('#chk-l').addEventListener('click', (event) => {
    const button = closest<HTMLButtonElement>(event, 'button');
    ITEMS.find((item) => item.key === button?.dataset.chk)?.open();
  });
  $button('#chk-hide').addEventListener('click', () => {
    void saveSetupProgress({ hide: true });
    toast('Checklist hidden', () => saveSetupProgress({ hide: false }));
  });
  $('#chk-tour').addEventListener('click', startTour);
  $('#me-tour').addEventListener('click', startTour);
}
