/* Adding money that is not pay: interest, dividends, a gift, something sold. */
import { keepsOptionsOpen } from '../app/deviceSettings.ts';
import { addRepeating } from '../app/repeating.ts';
import { $, $input, $select, esc } from '../lib/dom.ts';
import { clearInputs, numberOf, onSubmit, textOf } from '../lib/forms.ts';
import { money, nextDateNote } from '../lib/format.ts';
import { newId } from '../lib/numbers.ts';
import { accountName, assetAccounts, defaultAccountId, findAccount } from '../model/balances.ts';
import { isExtra, isPlanned, moneyIn, startsPlanned } from '../model/moneyIn.ts';
import { FREQUENCIES } from '../model/schedule.ts';
import type { Frequency } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { records, saveRecord } from '../state/records.ts';
import { fillAccountSelect, keepChoice } from './accounts.ts';
import { closeAddDialog, showAddError } from './addDialog.ts';
import { onLockScreen } from './lockScreen.ts';
import { dayName, drawSummary, onOptionsToggle } from './moreOptions.ts';
import { toast } from './toast.ts';

let hasChosenAccount = false;
let hasChosenPlan = false;

const pastEntries = () => records.pay.filter(isExtra);
const isAskedEachTime = () => !!$select('#i-rep').value && $input('#i-vary').checked;

export function drawAddMoneyIn() {
  fillAccountSelect($select('#i-to'), assetAccounts(), {
    empty: 'Not tracked',
    suggested: defaultAccountId(),
  });
  const names = [...new Set(pastEntries().map((p) => p.src))].filter(Boolean);
  $('#i-hist').innerHTML = names.map((name) => `<option value="${esc(name)}">`).join('');
  drawPlan();
}

/** Until chosen by hand, whether to plan with it follows the last one like it, then the account. */
function drawPlan() {
  const to = $select('#i-to').value;
  if (!hasChosenPlan) {
    const past = findPast();
    $input('#i-plan').checked = past?.to === to ? isPlanned(past) : startsPlanned(findAccount(to));
  }
  $('#i-hint').textContent = $input('#i-plan').checked
    ? 'It counts as take-home, so your plan has more to assign.'
    : 'It raises the balance and your net worth. Your plan stays as it is.';
  drawLine();
}
/** Says what will be saved while the options are closed. */
function drawLine() {
  const to = accountName($select('#i-to').value);
  const repeats = $select('#i-rep').value as Frequency | '';
  drawSummary('in', '', [
    dayName($input('#i-date').value || clock.today),
    to && `into ${to}`,
    $input('#i-plan').checked ? 'counts in your plan' : 'not in your plan',
    repeats && FREQUENCIES[repeats].name.toLowerCase(),
    isAskedEachTime() && 'amount asked each time',
  ]);
}
function drawRepeat() {
  $('#i-rx').hidden = !$select('#i-rep').value;
  $('#i-aml').textContent = isAskedEachTime() ? 'Amount (optional)' : 'Amount';
}
function findPast() {
  const name = textOf('#i-src').toLowerCase();
  return name ? pastEntries().findLast((p) => p.src.toLowerCase() === name) : undefined;
}
function onName() {
  const past = findPast();
  if (past && !hasChosenAccount && (!past.to || findAccount(past.to))) {
    $select('#i-to').value = past.to;
  }
  drawPlan();
}

function reset() {
  clearInputs('#i-src', '#i-amt', '#i-rep');
  $input('#i-vary').checked = false;
  if (!keepsOptionsOpen('in')) {
    $input('#i-date').value = clock.today;
  }
  hasChosenAccount = hasChosenPlan = false;
  drawRepeat();
  drawPlan();
}

async function add() {
  const src = textOf('#i-src');
  const amount = numberOf('#i-amt');
  const vary = isAskedEachTime();
  if (!src || !(amount > 0 || (vary && amount === 0))) {
    return showAddError(vary ? 'Say what it is' : 'Say what it is and add an amount');
  }
  const date = $input('#i-date').value || clock.today;
  const to = $select('#i-to').value;
  const repeats = $select('#i-rep').value as Frequency | '';
  const template = moneyIn(src, amount, to, $input('#i-plan').checked);
  showAddError('');
  closeAddDialog();
  reset();
  if (repeats) {
    const next = await addRepeating(repeats, date, { kind: 'pay', t: template, ...(vary ? { vary } : {}) });
    toast(`${src} repeats ${FREQUENCIES[repeats].name.toLowerCase()}${nextDateNote(next)}`);
  } else {
    void saveRecord('pay', { id: newId(), date, ...template });
    const name = accountName(to);
    toast(`Added ${money(amount)}${name ? ` to ${name}` : ''}`);
  }
}

export function initAddMoneyIn() {
  $('#i-src').addEventListener('input', onName);
  $('#i-to').addEventListener('change', () => {
    hasChosenAccount = true;
    keepChoice($select('#i-to'));
    drawPlan();
  });
  $('#i-plan').addEventListener('change', () => {
    hasChosenPlan = true;
    drawPlan();
  });
  $('#i-rep').addEventListener('change', drawRepeat);
  $('#i-vary').addEventListener('change', drawRepeat);
  $('#f-in').addEventListener('change', drawLine);
  onOptionsToggle('in', drawLine);
  onLockScreen(() => {
    reset();
    $('#i-hist').innerHTML = '';
  });
  onSubmit('#f-in', add, showAddError);
}
