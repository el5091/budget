/* First-time setup: two questions, then the app. Nothing is saved until the end; locking discards the answers.
   Savings, cards, loans, the split and the recovery key come later, as steps on Overview. */
import { addDays, dayOf, parseDate } from '../lib/dates.ts';
import { $, $dialog, $input, $select, closest, esc } from '../lib/dom.ts';
import { numberBox, settleAll } from '../lib/numberBox.ts';
import { roundCents, toNumber } from '../lib/numbers.ts';
import { frequencyOptions } from '../model/schedule.ts';
import type { Frequency, SetupProgress } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import type { Entry } from '../state/records.ts';
import { saveRecords } from '../state/records.ts';
import { session } from '../state/session.ts';
import { SETUP_ID, hasNoData, setupProgress } from '../state/setupProgress.ts';
import { openBackup } from './backup.ts';
import { onLockScreen } from './lockScreen.ts';
import { goTo } from './router.ts';
import { toast } from './toast.ts';
import { touchScreen } from './touchScreen.ts';

/** The same on every device, so two that were both asked end up with one account and one paycheck. */
const FIRST_ID = 'first';

interface Draft {
  step: number;
  balance: string;
  net: string;
  freq: Frequency;
  next: string;
}
interface Step {
  title: string;
  intro: string;
  html: (draft: Draft) => string;
  /** Copies what is on screen into the draft. */
  read: (draft: Draft) => void;
  problem: (draft: Draft) => string;
}

let draft: Draft | null = null;
let wasOffered = false;

function nextFriday() {
  const FRIDAY = 5;
  const days = (FRIDAY - parseDate(clock.today).getDay() + 7) % 7;
  return addDays(clock.today, days || 7);
}
const newDraft = (): Draft => ({ step: 0, balance: '', net: '', freq: 'biweekly', next: nextFriday() });
const amountInput = (id: string, value: string) => numberBox(id, { value, placeholder: '0.00' });

const STEPS: Step[] = [
  {
    title: 'How much is in the account you spend from?',
    intro: 'Usually your checking account. Savings, cards and loans can wait until later.',
    html: ({ balance }) =>
      `<label class="amt">Balance now${amountInput('su-bal', balance)}</label><div class="row"><button type="button" class="sg" data-su="restore">I have a backup to restore</button></div>`,
    read(d) {
      d.balance = $input('#su-bal').value;
    },
    problem: ({ balance }) => (balance.trim() ? '' : 'Enter a balance, or skip setup for now.'),
  },
  {
    title: 'When is your next payday?',
    intro: 'On payday, the app asks how much really came in. Nothing is logged until you answer.',
    html: ({ net, freq, next }) =>
      `<div class="edf"><label>Next payday<input id="su-next" type="date" min="${addDays(clock.today, 1)}" value="${esc(next)}"></label>
      <label>How often<select id="su-freq">${frequencyOptions(freq)}</select></label>
      <label class="full amt">About how much you take home (optional)${amountInput('su-net', net)}</label></div>`,
    read(d) {
      d.net = $input('#su-net').value;
      d.freq = $select('#su-freq').value as Frequency;
      d.next = $input('#su-next').value;
    },
    problem: ({ next }) =>
      next > clock.today ? '' : 'Pick a date after today. Today’s balance already includes past paychecks.',
  },
];

function drawSetup() {
  if (!draft) {
    return;
  }
  const step = STEPS[draft.step]!;
  const isFirst = draft.step === 0;
  $('#su-n').textContent = `Question ${draft.step + 1} of ${STEPS.length}`;
  $('#su-st').dataset.l = String(draft.step + 1);
  $('#su-h').textContent = step.title;
  $('#su-p').textContent = step.intro;
  $('#su-e').textContent = '';
  $('#su-x').hidden = !isFirst;
  $('#su-bk').hidden = $('#su-sk').hidden = isFirst;
  $('#su-go').textContent = isFirst ? 'Continue' : 'Finish';
  $('#su-b').innerHTML = step.html(draft);
  $('#su').scrollTop = 0;
}

export function openSetup() {
  wasOffered = true;
  draft = newDraft();
  drawSetup();
  if (!$dialog('#su').open) {
    $dialog('#su').showModal();
  }
  if (!touchScreen.matches) {
    $('#su-bal').focus();
  }
}
export function closeSetup() {
  draft = null;
  $('#su-b').innerHTML = '';
  $dialog('#su').close();
}
/** Opens setup by itself, once, for someone with nothing entered yet. */
export function offerSetup() {
  if (wasOffered) {
    return;
  }
  wasOffered = true;
  setTimeout(() => {
    if (session.key && hasNoData() && !setupProgress().done) {
      openSetup();
    }
  }, 0);
}
/** Entries arrived from another device while setup was open. */
export function closeSetupIfOpen() {
  if (draft) {
    closeSetup();
  }
}

/** Takes the answer on screen and goes on, or says what is wrong with it. */
function next() {
  if (!draft) {
    return;
  }
  const step = STEPS[draft.step]!;
  const unreadable = settleAll($('#su-b'));
  step.read(draft);
  const problem = unreadable || step.problem(draft);
  if (problem) {
    $('#su-e').textContent = problem;
  } else if (draft.step === STEPS.length - 1) {
    void finish({ hasAccount: true, hasPayday: true });
  } else {
    draft.step++;
    drawSetup();
  }
}
function goBack() {
  if (draft) {
    STEPS[draft.step]!.read(draft);
    draft.step--;
    drawSetup();
  }
}

/** `since` marks who started with the two questions. Accounts from before keep their own list of steps. */
function progressAfterSetup(): SetupProgress {
  const progress = setupProgress();
  const isNew = !progress.done || progress.since;
  return {
    ...progress,
    done: clock.today,
    ...(isNew ? { since: progress.since ?? clock.today } : {}),
  };
}
async function finish({ hasAccount, hasPayday }: { hasAccount: boolean; hasPayday: boolean }) {
  if (!draft) {
    return;
  }
  const { balance, net, freq, next } = draft;
  closeSetup();
  const entries: Entry[] = [];
  if (hasAccount) {
    const open = roundCents(toNumber(balance));
    entries.push({ collection: 'acct', record: { id: FIRST_ID, name: 'Checking', type: 'checking', open } });
  }
  if (hasPayday) {
    const amount = roundCents(toNumber(net));
    entries.push({
      collection: 'rec',
      record: {
        id: FIRST_ID,
        kind: 'pay',
        freq,
        start: next,
        day: dayOf(next),
        active: true,
        adj: true,
        vary: true,
        t: { src: 'Paycheck', gross: amount, tax: 0, net: amount, to: FIRST_ID },
      },
    });
  }
  entries.push({ collection: 'cfg', record: { ...progressAfterSetup(), id: SETUP_ID } });
  await saveRecords(entries); // all at once: closing the app now cannot leave half of it
  if (!session.key) {
    return;
  }
  goTo('overview');
  if (hasAccount) {
    toast('Your budget is ready');
  }
}

export function initSetup() {
  $('#su-b').addEventListener('click', (event) => {
    if (closest(event, '[data-su=restore]')) {
      closeSetup();
      openBackup();
    }
  });
  $('#su-b').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.dataset.num) {
      event.preventDefault();
      next();
    }
  });
  $('#su-go').addEventListener('click', next);
  $('#su-sk').addEventListener('click', () => void finish({ hasAccount: true, hasPayday: false }));
  $('#su-bk').addEventListener('click', goBack);
  $('#su-x').addEventListener('click', () => void finish({ hasAccount: false, hasPayday: false }));
  $('#su').addEventListener('cancel', (event) => event.preventDefault());
  onLockScreen(() => {
    closeSetup();
    wasOffered = false;
  });
}
