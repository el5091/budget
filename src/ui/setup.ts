/* First-time setup: balances, paycheck, targets. Nothing is saved until the end; locking discards the draft. */
import { recoveryKeyDate } from '../app/recovery.ts';
import { addDays, dayOf, parseDate } from '../lib/dates.ts';
import { $, $dialog, $input, $select, closest, esc, find } from '../lib/dom.ts';
import { moneyWhole } from '../lib/format.ts';
import { numberBox, settleAll } from '../lib/numberBox.ts';
import { newId, roundCents, sumBy, toNumber } from '../lib/numbers.ts';
import { accountType, accountTypeOptions, isOwedType } from '../model/accountTypes.ts';
import { BUCKETS, chip, perBucket } from '../model/buckets.ts';
import { withSplit } from '../model/paychecks.ts';
import { FREQUENCIES, frequencyOptions } from '../model/schedule.ts';
import { getTargets, isAmountTarget, unitFields } from '../model/targets.ts';
import type { AccountType, Bucket, Frequency } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { saveRecord } from '../state/records.ts';
import { session } from '../state/session.ts';
import { hasNoData, saveSetupProgress, setupProgress } from '../state/setupProgress.ts';
import { openBackup } from './backup.ts';
import { onLockScreen } from './lockScreen.ts';
import { goTo } from './router.ts';
import { SplitEditor } from './splitEditor.ts';
import { stepper } from './stepper.ts';
import { toast } from './toast.ts';
import { offerRecovery } from './recovery.ts';
import { startTour } from './tour.ts';

interface DraftAccount {
  id: string;
  name: string;
  type: AccountType;
  balance: string;
}
type StepName = 'accounts' | 'paycheck' | 'targets';
interface Draft {
  step: number;
  /** Which steps were filled in rather than skipped. */
  done: Partial<Record<StepName, boolean>>;
  accounts: DraftAccount[];
  paycheck: {
    varies: boolean;
    paidEarly: boolean;
    net: string;
    gross: string;
    freq: Frequency;
    next: string;
    to: string;
  };
  targets: Record<Bucket, number>;
}
interface Step {
  name: StepName;
  title: string;
  intro: (draft: Draft) => string;
  html: (draft: Draft) => string;
  /** Copies what is on screen into the draft. */
  read: (draft: Draft) => void;
  problem: (draft: Draft) => string;
  setUp?: () => void;
}

let draft: Draft | null = null;
let wasOffered = false;

const isFilled = (a: DraftAccount) => a.balance.trim() !== '';
const nameOf = (a: DraftAccount) => a.name.trim() || accountType(a.type).name;
const assetsIn = (d: Draft) =>
  d.accounts
    .filter((a) => isFilled(a) && !isOwedType(a.type))
    .map((a) => ({ id: a.id, name: nameOf(a), type: a.type }));
const split = new SplitEditor('su', () => (draft ? assetsIn(draft) : []));

const draftAccount = (name: string, type: AccountType): DraftAccount => ({
  id: newId(),
  name,
  type,
  balance: '',
});
function nextFriday() {
  const FRIDAY = 5;
  const days = (FRIDAY - parseDate(clock.today).getDay() + 7) % 7;
  return addDays(clock.today, days || 7);
}
function newDraft(): Draft {
  const targets = getTargets();
  return {
    step: 0,
    done: {},
    accounts: [
      draftAccount('Checking', 'checking'),
      draftAccount('Savings', 'savings'),
      draftAccount('Credit card', 'credit'),
    ],
    paycheck: {
      varies: true,
      paidEarly: true,
      net: '',
      gross: '',
      freq: 'biweekly',
      next: nextFriday(),
      to: '',
    },
    targets: perBucket(({ key }) => (isAmountTarget(targets, key) ? 0 : targets[key])),
  };
}

const amountInput = (id: string, value: string) => numberBox(id, { value, placeholder: '0.00' });
const balanceLabel = (type: string) => (isOwedType(type) ? 'You owe now' : 'Balance now');

const accountsStep: Step = {
  name: 'accounts',
  title: 'What do you have right now?',
  intro: () =>
    'Enter today’s balances, so your budget starts from real numbers. Leave any you don’t have blank. For cards and loans, enter what you owe.',
  html: (d) =>
    `${d.accounts
      .map(
        ({ id, name, type, balance }) =>
          `<div class="sur"><label>Account<input id="su-name-${id}" value="${esc(name)}" autocomplete="off"></label><label>Type<select id="su-type-${id}" data-su="type">${accountTypeOptions(type)}</select></label><label><span>${balanceLabel(type)}</span>${amountInput(`su-bal-${id}`, balance)}</label><button type="button" class="x" data-su="remove" data-id="${id}" aria-label="Remove ${esc(name || 'account')}">×</button></div>`,
      )
      .join(
        '',
      )}<div class="row"><button type="button" data-su="add">Add another account</button><button type="button" class="sg" data-su="restore">I have a backup to restore</button></div>`,
  read(d) {
    for (const account of d.accounts) {
      account.name = $input(`#su-name-${account.id}`).value;
      account.type = $select(`#su-type-${account.id}`).value as AccountType;
      account.balance = $input(`#su-bal-${account.id}`).value;
    }
  },
  problem: (d) => (d.accounts.some(isFilled) ? '' : 'Enter at least one balance, or skip setup for now.'),
};

const paycheckStep: Step = {
  name: 'paycheck',
  title: 'When do you get paid?',
  intro: (d) =>
    d.paycheck.varies
      ? 'On payday, the app asks how much came in. Nothing is logged until you answer.'
      : 'The same paycheck is added on its own every payday.',
  html(d) {
    const { paycheck } = d;
    const accounts = assetsIn(d);
    if (!accounts.some((a) => a.id === paycheck.to)) {
      paycheck.to = (accounts.find((a) => a.type === 'checking') ?? accounts[0])?.id ?? '';
    }
    const { varies } = paycheck;
    const selected = (isOn: boolean) => (isOn ? ' selected' : '');
    const net = amountInput('su-net', paycheck.net);
    const gross = `<label>Before taxes (optional)${amountInput('su-gross', paycheck.gross)}</label>`;
    return `<div class="edf"><label class="full">Amount<select id="su-vary"><option value="1"${selected(varies)}>It varies</option><option value=""${selected(!varies)}>Same every time</option></select></label>
      <label${varies ? ' class="full"' : ''}>${varies ? 'Typical take-home (optional, a guess is fine)' : 'Take-home per check'}${net}</label>${varies ? '' : gross}
      <label>How often<select id="su-freq">${frequencyOptions(paycheck.freq)}</select></label>
      <label>Next payday<input id="su-next" type="date" min="${addDays(clock.today, 1)}" value="${esc(paycheck.next)}"></label>
      ${split.html(paycheck.to)}
      <label class="ck"><input type="checkbox" id="su-adj"${paycheck.paidEarly ? ' checked' : ''}>Paid a day early when payday is a weekend or bank holiday</label></div>`;
  },
  setUp: () => split.draw(),
  read({ paycheck }) {
    paycheck.varies = $select('#su-vary').value === '1';
    paycheck.net = $input('#su-net').value;
    paycheck.gross = find<HTMLInputElement>('#su-gross')?.value ?? paycheck.gross;
    paycheck.freq = $select('#su-freq').value as Frequency;
    paycheck.next = $input('#su-next').value;
    paycheck.to = $select('#su-to').value;
    paycheck.paidEarly = $input('#su-adj').checked;
  },
  problem({ paycheck }) {
    const net = toNumber(paycheck.net);
    const gross = toNumber(paycheck.gross);
    if (!paycheck.varies && !(net > 0)) {
      return 'Enter your take-home amount, or skip this step.';
    }
    if (!paycheck.varies && gross && gross < net) {
      return 'Before taxes should be more than take-home.';
    }
    if (paycheck.next <= clock.today) {
      return 'Pick a date after today — today’s balances already include past paychecks.';
    }
    return split.problem(net);
  },
};

const targetTotal = (d: Draft) => sumBy(BUCKETS, (b) => d.targets[b.key]);
const targetsStep: Step = {
  name: 'targets',
  title: 'How do you want to split it?',
  intro: () => 'Pick a share of your take-home for each bucket. You can change these any time in Plan.',
  html: (d) =>
    `${BUCKETS.map(({ key, name, color }) => {
      const attributes = `id="su-t-${key}" max="100" aria-label="${name}, percent of take-home" value="${d.targets[key]}"`;
      return `<div class="sut">${chip(color, name)}<span class="mute" id="su-a-${key}"></span><span class="pc">${stepper(attributes, name)}%</span></div>`;
    }).join('')}<p id="su-sum" class="mute"></p>`,
  setUp: drawTargetTotal,
  read(d) {
    d.targets = perBucket(({ key }) => Math.max(0, toNumber($input(`#su-t-${key}`).value)));
  },
  problem: (d) => (targetTotal(d) === 100 ? '' : 'The four shares need to add up to 100%.'),
};

function drawTargetTotal() {
  if (!draft) {
    return;
  }
  targetsStep.read(draft);
  const { paycheck, targets } = draft;
  const monthly = draft.done.paycheck ? toNumber(paycheck.net) * FREQUENCIES[paycheck.freq].perMonth : 0;
  for (const { key } of BUCKETS) {
    $(`#su-a-${key}`).textContent = monthly
      ? `about ${moneyWhole((monthly * targets[key]) / 100)} a month`
      : '';
  }
  const total = targetTotal(draft);
  const rest =
    total < 100 ? `${roundCents(100 - total)}% left to place` : `${roundCents(total - 100)}% too much`;
  $('#su-sum').textContent = total === 100 ? 'Adds up to 100%.' : `Adds up to ${total}% — ${rest}.`;
  $('#su-sum').className = total === 100 ? 'mute' : 'neg';
}

const STEPS = [accountsStep, paycheckStep, targetsStep];
const currentStep = (d: Draft) => STEPS[d.step]!;

function drawSetup() {
  if (!draft) {
    return;
  }
  const step = currentStep(draft);
  const isFirst = draft.step === 0;
  const isLast = draft.step === STEPS.length - 1;
  $('#su-n').textContent = `Step ${draft.step + 1} of ${STEPS.length}`;
  $('#su-st').dataset.l = String(draft.step + 1);
  $('#su-h').textContent = step.title;
  $('#su-p').textContent = step.intro(draft);
  $('#su-e').textContent = '';
  $('#su-x').textContent = isFirst ? 'Skip setup' : 'Finish now';
  $('#su-bk').hidden = $('#su-sk').hidden = isFirst;
  $('#su-go').textContent = isLast ? 'Finish' : 'Continue';
  $('#su-b').innerHTML = step.html(draft);
  step.setUp?.();
  $('#su').scrollTop = 0;
}

export function openSetup() {
  wasOffered = true;
  draft = newDraft();
  split.rows = [];
  drawSetup();
  if (!$dialog('#su').open) {
    $dialog('#su').showModal();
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

/** Leaves the current step, filled in or skipped. */
function advance(isFilledIn: boolean) {
  if (!draft) {
    return;
  }
  const step = currentStep(draft);
  if (isFilledIn) {
    const unreadable = settleAll($('#su-b'));
    step.read(draft);
    const problem = unreadable || step.problem(draft);
    if (problem) {
      $('#su-e').textContent = problem;
      return;
    }
  }
  draft.done[step.name] = isFilledIn;
  if (draft.step === STEPS.length - 1) {
    void finish();
    return;
  }
  draft.step++;
  drawSetup();
}
function goBack() {
  if (draft) {
    currentStep(draft).read(draft);
    draft.step--;
    drawSetup();
  }
}

async function finish() {
  if (!draft) {
    return;
  }
  const { accounts, paycheck, targets, done } = draft;
  const parts = done.paycheck ? split.read() : [];
  closeSetup();
  if (done.accounts) {
    for (const account of accounts.filter(isFilled)) {
      const { id, type } = account;
      const open = roundCents(toNumber(account.balance));
      await saveRecord('acct', { id, name: nameOf(account), type, open });
    }
  }
  if (done.paycheck) {
    const { varies, freq, next } = paycheck;
    const net = roundCents(toNumber(paycheck.net));
    const gross = varies ? 0 : roundCents(toNumber(paycheck.gross));
    await saveRecord('rec', {
      id: newId(),
      kind: 'pay',
      freq,
      start: next,
      day: dayOf(next),
      active: true,
      adj: paycheck.paidEarly,
      ...(varies ? { vary: true } : {}),
      t: {
        src: 'Paycheck',
        gross: gross || net,
        tax: gross ? roundCents(gross - net) : 0,
        net,
        to: paycheck.to,
        ...withSplit(parts),
      },
    });
  }
  if (done.targets) {
    await saveRecord('cfg', { ...getTargets(), ...targets, ...unitFields('pct') });
  }
  await saveSetupProgress({ done: clock.today });
  if (!session.key) {
    return;
  }
  goTo('overview');
  if (done.accounts) {
    toast('Your budget is ready');
    const tour = () => {
      if (session.key && !setupProgress().tour) {
        startTour();
      }
    };
    setTimeout(() => {
      if (session.key && !recoveryKeyDate()) {
        offerRecovery(tour);
      } else {
        tour();
      }
    }, 500);
  }
}

function onButton(event: Event) {
  const button = closest(event, 'button[data-su]');
  if (!button || !draft) {
    return;
  }
  accountsStep.read(draft);
  if (button.dataset.su === 'add') {
    const account = draftAccount('', 'checking');
    draft.accounts.push(account);
    drawSetup();
    $(`#su-name-${account.id}`).focus();
  } else if (button.dataset.su === 'remove') {
    draft.accounts = draft.accounts.filter((a) => a.id !== button.dataset.id);
    drawSetup();
  } else {
    closeSetup();
    openBackup();
  }
}
function onChange(event: Event) {
  const target = event.target as HTMLSelectElement;
  if (!draft) {
    return;
  }
  if (target.id === 'su-vary') {
    paycheckStep.read(draft);
    drawSetup();
  } else if (target.dataset.su === 'type') {
    target.closest('.sur')!.querySelector('label span')!.textContent = balanceLabel(target.value);
  }
}

export function initSetup() {
  $('#su-b').addEventListener('input', () => {
    if (draft && currentStep(draft) === targetsStep) {
      drawTargetTotal();
    }
  });
  $('#su-b').addEventListener('change', onChange);
  $('#su-b').addEventListener('click', onButton);
  $('#su-go').addEventListener('click', () => advance(true));
  $('#su-sk').addEventListener('click', () => advance(false));
  $('#su-bk').addEventListener('click', goBack);
  $('#su-x').addEventListener('click', () => void finish());
  $('#su').addEventListener('cancel', (event) => event.preventDefault());
  onLockScreen(() => {
    closeSetup();
    wasOffered = false;
  });
}
