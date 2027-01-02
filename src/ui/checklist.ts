/* What to set up next, on Overview. */
import { recoveryKeyDate } from '../app/recovery.ts';
import { isRecoveryKeyDue } from '../app/recoveryDue.ts';
import { $, $button } from '../lib/dom.ts';
import { isExtra } from '../model/moneyIn.ts';
import { TARGETS_ID } from '../model/targets.ts';
import type { SetupProgress } from '../model/types.ts';
import { isLoaded, records } from '../state/records.ts';
import { session } from '../state/session.ts';
import { hasNoData, saveSetupProgress, setupProgress } from '../state/setupProgress.ts';
import { openAddDialog } from './addDialog.ts';
import { openBackup } from './backup.ts';
import { offerRecovery, openRecovery } from './recovery.ts';
import { showPart } from './parts.ts';
import { goTo } from './router.ts';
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
    text: 'Choose how to split your pay',
    isDone: () => records.cfg.some((c) => c.id === TARGETS_ID),
    open: () => {
      showPart('plans');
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
    open: () => (isRecoveryKeyDue() ? offerRecovery() : openRecovery()),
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
/** Who started with the two questions is asked for the rest here, and for the key once there is something to lose. */
const steps = (): Item[] =>
  setupProgress().since ? [acct, pay, more, exp, plan, rk, bk] : [acct, pay, plan, exp, rk, bk];

function nextItem(): Item | undefined {
  if (isRecoveryKeyDue()) {
    return rk;
  }
  const isWaiting = (item: Item) => item === rk && !!setupProgress().since;
  return steps().find((item) => !item.isDone() && !isWaiting(item));
}
/** Without these there is not much of a budget yet. The others improve or protect what is there. */
export const isStarting = () => [acct, pay, exp].some((item) => !item.isDone());

export function drawChecklist() {
  const progress = setupProgress();
  const isOpen = !!session.key && isLoaded();
  const isEmpty = hasNoData();
  const next = nextItem();
  const isKeyDue = isRecoveryKeyDue();
  const isUseful = isEmpty || isKeyDue || (!progress.hide && !!next);
  $('#chk').hidden = !(isOpen && isUseful);
  $('#chk-go').dataset.chk = next?.key ?? '';
  $('#chk-t').textContent = next ? `Next: ${next.text}` : '';
  const done = steps().filter((item) => item.isDone()).length;
  $('#chk-n').innerHTML = `${done} of ${steps().length}<span class="vh"> done</span>`;
  $('#chk-w').textContent = isKeyDue
    ? 'Nobody can reset your passphrase. With a key, forgetting it does not lose your budget.'
    : '';
  $('#chk-hide').hidden = isEmpty || isKeyDue;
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
