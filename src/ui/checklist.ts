/* What to set up next, on Overview. */
import { recoveryKeyDate } from '../app/recovery.ts';
import { $, $button } from '../lib/dom.ts';
import { isExtra } from '../model/moneyIn.ts';
import { TARGETS_ID } from '../model/targets.ts';
import type { SetupProgress } from '../model/types.ts';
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
  /** For a step that is not for everyone: what × saves, so only this one goes. */
  skip?: { label: string; progress: SetupProgress; undo: SetupProgress };
}
/** Done one after the other: Overview only names the next. */
const STEPS = {
  acct: {
    key: 'acct',
    text: 'Add your accounts',
    isDone: () => records.acct.length > 0,
    open: () => (hasNoData() ? openSetup() : openAddDialog('acct')),
  },
  pay: {
    key: 'pay',
    text: 'Set up your paycheck',
    isDone: () =>
      records.pay.some((p) => !isExtra(p)) || records.rec.some((r) => r.kind === 'pay' && !isExtra(r.t)),
    open: () => openAddDialog('pay', { withOptions: true }),
  },
  plan: {
    key: 'plan',
    text: 'Choose your targets',
    isDone: () => records.cfg.some((c) => c.id === TARGETS_ID),
    open: () => {
      showPart('month');
      goTo('plan');
    },
  },
  exp: {
    key: 'exp',
    text: 'Add your first expense',
    isDone: () => records.exp.length > 0,
    open: () => openAddDialog('exp'),
  },
  rk: {
    key: 'rk',
    text: 'Save a recovery key',
    isDone: () => !!recoveryKeyDate(),
    open: openRecovery,
  },
  bk: { key: 'bk', text: 'Save a backup', isDone: () => !!setupProgress().backup, open: openBackup },
  more: {
    key: 'more',
    text: 'Add your savings, cards and loans',
    isDone: () => records.acct.length > 1 || !!setupProgress().only,
    open: () => openAddDialog('acct'),
    skip: { label: 'I have no others', progress: { only: true }, undo: { only: false } },
  },
} satisfies Record<string, Item>;
const { acct, pay, plan, exp, rk, bk, more } = STEPS;
/** Who started with the two questions is asked for the rest here. */
const steps = (): Item[] =>
  setupProgress().since ? [acct, pay, more, exp, plan, rk, bk] : [acct, pay, plan, exp, rk, bk];

const nextItem = (): Item | undefined => steps().find((item) => !item.isDone());
/** Without these there is not much of a budget yet. The others improve or protect what is there. */
export const isStarting = () => [acct, pay, exp].some((item) => !item.isDone());

export function drawChecklist() {
  const progress = setupProgress();
  const isOpen = !!session.key && isLoaded();
  const isEmpty = hasNoData();
  const next = nextItem();
  const isUseful = isEmpty || (!progress.hide && !!next);
  $('#chk').hidden = !(isOpen && isUseful);
  $('#chk-go').dataset.chk = next?.key ?? '';
  $('#chk-t').textContent = next ? `Next: ${next.text}` : '';
  const done = steps().filter((item) => item.isDone()).length;
  $('#chk-n').innerHTML = `${done} of ${steps().length}<span class="vh"> done</span>`;
  $('#chk-hide').hidden = isEmpty;
  $('#chk-hide').ariaLabel = $('#chk-hide').dataset.tip = next?.skip?.label ?? 'Hide these steps';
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
    const skip = nextItem()?.skip;
    if (skip) {
      void saveSetupProgress(skip.progress);
      toast('Skipped. You can add accounts any time', () => saveSetupProgress(skip.undo));
      return;
    }
    void saveSetupProgress({ hide: true });
    toast('No more steps to set up will be shown', () => saveSetupProgress({ hide: false }));
  });
}
