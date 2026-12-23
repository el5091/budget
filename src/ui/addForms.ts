/* Adding an expense, a paycheck, an IOU or an account. (Stocks are in addStock.ts.) */
import { addRepeating } from '../app/repeating.ts';
import { guessCategory } from '../app/sortWords.ts';
import { addDays } from '../lib/dates.ts';
import { $, $input, $select, esc, setHtml } from '../lib/dom.ts';
import { clearInputs, numberOf, onSubmit, textOf } from '../lib/forms.ts';
import { money, moneyWhole, nextDateNote } from '../lib/format.ts';
import { newId, roundCents } from '../lib/numbers.ts';
import { accountTypeOptions, isOwedType } from '../model/accountTypes.ts';
import { assetAccounts, defaultAccountId, liabilityAccounts } from '../model/balances.ts';
import { BUCKETS, bucketInfo, categoryInfo, categoryOptions } from '../model/buckets.ts';
import { splitAmounts, withSplit } from '../model/paychecks.ts';
import { FREQUENCIES, frequencyOptions } from '../model/schedule.ts';
import { getTargets, isAmountTarget } from '../model/targets.ts';
import type {
  AccountType,
  Category,
  ExpenseTemplate,
  Frequency,
  IsoDate,
  PaycheckTemplate,
} from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { records, saveRecord } from '../state/records.ts';
import { fillAccountSelect, keepChoice } from './accounts.ts';
import { closeAddDialog, showAddError } from './addDialog.ts';
import { SplitEditor } from './splitEditor.ts';
import { toast } from './toast.ts';

const DATE_INPUTS = ['#e-date', '#p-date', '#o-date'];
const paycheckSplit = new SplitEditor('p');
let splitAccounts = '';

/** Keeps the forms' account lists in step with the accounts. */
export function drawAddForms() {
  const assets = assetAccounts();
  fillAccountSelect($select('#e-from'), records.acct, {
    empty: 'Not tracked',
    suggested: defaultAccountId(),
  });
  fillAccountSelect($select('#p-to'), assets, { empty: 'Not tracked', suggested: defaultAccountId() });
  const key = assets.map((a) => a.id + a.name).join('|');
  if (key !== splitAccounts) {
    splitAccounts = key;
    paycheckSplit.draw();
  }
  drawDestination();
}
/** Moves untouched date boxes along at midnight. */
export function followNewDay() {
  for (const selector of DATE_INPUTS) {
    if ($input(selector).value === addDays(clock.today, -1)) {
      $input(selector).value = clock.today;
    }
  }
}
const repeatNote = (freq: Frequency, next: IsoDate | null) =>
  `repeats ${FREQUENCIES[freq].name.toLowerCase()}${nextDateNote(next)}`;

/* ---- Expense ---- */

let hasChosenBucket = false;
/** The bucket the destination was last offered for: a new bucket gets a new suggestion. */
let destinationFor = '';

/** Which accounts the money can go to, and what that means, for the chosen bucket. */
function destinationChoices(category: string) {
  const cards = liabilityAccounts();
  const into = bucketInfo(category)?.accountType;
  if (!records.acct.length) {
    return null;
  }
  if (into) {
    const suggested = records.acct.find((a) => a.type === into)?.id;
    return { label: 'Moves into', accounts: records.acct, empty: 'Not tracked', suggested };
  }
  if (category === 'xfer') {
    return { label: 'To account', accounts: records.acct, empty: 'Not tracked' };
  }
  return cards.length ? { label: 'Pays down (optional)', accounts: cards, empty: 'Nothing' } : null;
}
function drawDestination() {
  const category = $select('#e-cat').value;
  const select = $select('#e-to');
  const choices = destinationChoices(category);
  $('#e-tow').hidden = !choices;
  if (!choices) {
    select.value = '';
    return;
  }
  $('#e-tol').textContent = choices.label;
  if (category !== destinationFor) {
    select.value = '';
  }
  destinationFor = category;
  fillAccountSelect(select, choices.accounts, choices);
}

function sortByDescription() {
  const description = textOf('#e-desc');
  const hint = $('#e-hint');
  const lower = description.toLowerCase();
  const past = description ? records.exp.findLast((e) => e.desc.toLowerCase() === lower) : undefined;
  const guess = past ? null : guessCategory(description);
  if (past) {
    $input('#e-amt').value ||= String(past.amt);
    if (past.from) {
      $select('#e-from').value = past.from;
    }
  }
  const category = past?.cat ?? guess?.category;
  if (!category) {
    hint.textContent = '';
    return;
  }
  if (hasChosenBucket) {
    return;
  }
  $select('#e-cat').value = category;
  drawDestination();
  if (past?.to) {
    $select('#e-to').value = past.to;
  }
  const reason = past ? 'matched your past entry' : `keyword “${guess!.word}”`;
  hint.innerHTML = `Auto-sorted into <b>${categoryInfo(category).name}</b> — ${esc(reason)}`;
}

async function addExpense() {
  const template: ExpenseTemplate = {
    desc: textOf('#e-desc'),
    amt: numberOf('#e-amt'),
    cat: $select('#e-cat').value as Category,
    from: $select('#e-from').value,
    to: $('#e-tow').hidden ? '' : $select('#e-to').value,
  };
  if (!template.desc || !(template.amt > 0)) {
    return showAddError('Add a description and an amount');
  }
  const date = $input('#e-date').value || clock.today;
  const repeats = $select('#e-rep').value as Frequency | '';
  closeAddDialog();
  clearInputs('#e-desc', '#e-amt', '#e-rep');
  showAddError('');
  $('#e-hint').textContent = '';
  hasChosenBucket = false;
  destinationFor = '';
  if (repeats) {
    const next = await addRepeating(repeats, date, { kind: 'exp', t: template });
    toast(`${template.desc} ${repeatNote(repeats, next)}`);
  } else {
    void saveRecord('exp', { id: newId(), date, ...template });
    toast(`Added ${money(template.amt)} to ${categoryInfo(template.cat).name}`);
  }
}

/* ---- Paycheck: gross, taxes and take-home fill each other in ---- */

/** Whichever of the two was typed last stays; the other follows gross. */
let lastTyped: 'tax' | 'net' = 'net';
const setNumber = (selector: string, value: number) => {
  $input(selector).value = String(roundCents(value));
};

function drawPaycheckHint() {
  paycheckSplit.drawNote();
  const gross = numberOf('#p-gross');
  const net = numberOf('#p-net');
  const targets = getTargets();
  if (!gross && !net) {
    $('#p-hint').textContent = 'Enter gross plus either taxes or take-home — the other fills itself.';
    return;
  }
  const rate = gross ? `Effective rate <b>${((numberOf('#p-tax') / gross) * 100).toFixed(1)}%</b> · ` : '';
  const shares = BUCKETS.map(({ key, name }) =>
    isAmountTarget(targets, key)
      ? `${name} ${moneyWhole(targets[key])}/mo flat`
      : `${name} ${moneyWhole((net * targets[key]) / 100)}`,
  );
  $('#p-hint').innerHTML = `${rate}Targets from this check: ${shares.join(' · ')}`;
}
function onGross() {
  if (lastTyped === 'net' && $input('#p-net').value) {
    setNumber('#p-tax', numberOf('#p-gross') - numberOf('#p-net'));
  } else if ($input('#p-tax').value) {
    setNumber('#p-net', numberOf('#p-gross') - numberOf('#p-tax'));
  }
  drawPaycheckHint();
}
function onTax() {
  lastTyped = 'tax';
  setNumber('#p-net', numberOf('#p-gross') - numberOf('#p-tax'));
  drawPaycheckHint();
}
function onNet() {
  lastTyped = 'net';
  if ($input('#p-gross').value) {
    setNumber('#p-tax', numberOf('#p-gross') - numberOf('#p-net'));
  }
  drawPaycheckHint();
}
function copyLastPaycheck() {
  const [last] = [...records.pay].sort((a, b) => b.date.localeCompare(a.date));
  if (!last) {
    return showAddError('No paycheck logged yet');
  }
  $input('#p-src').value = last.src;
  $input('#p-gross').value = String(last.gross);
  $input('#p-tax').value = String(last.tax);
  $input('#p-net').value = String(last.net);
  if (last.to) {
    $select('#p-to').value = last.to;
  }
  paycheckSplit.load(last.split);
  drawPaycheckHint();
}

async function addPaycheck() {
  const gross = numberOf('#p-gross');
  const net = numberOf('#p-net');
  const problem = net > 0 ? paycheckSplit.problem(net) : 'Add at least a take-home amount';
  if (problem) {
    return showAddError(problem);
  }
  const date = $input('#p-date').value || clock.today;
  const repeats = $select('#p-rep').value as Frequency | '';
  const split = paycheckSplit.read();
  const template: PaycheckTemplate = {
    src: textOf('#p-src'),
    gross: gross || net,
    tax: gross ? numberOf('#p-tax') : 0,
    net,
    to: $select('#p-to').value,
    ...withSplit(repeats ? split : splitAmounts(split, net)), // a rule keeps its percentages
  };
  const vary = $input('#p-vary').checked;
  const adj = $input('#p-adj').checked;
  showAddError('');
  closeAddDialog();
  clearInputs('#p-gross', '#p-tax', '#p-net', '#p-rep');
  $('#p-rx').hidden = true;
  $input('#p-vary').checked = false;
  paycheckSplit.setRows([]);
  drawPaycheckHint();
  if (repeats) {
    const next = await addRepeating(repeats, date, {
      kind: 'pay',
      t: template,
      adj,
      ...(vary ? { vary } : {}),
    });
    toast(`Paycheck ${repeatNote(repeats, next)}`);
  } else {
    void saveRecord('pay', { id: newId(), date, ...template });
    toast(`Paycheck added · ${money(net)} take-home`);
  }
}

/* ---- IOU and account ---- */

function addIou() {
  const who = textOf('#o-who');
  const amt = numberOf('#o-amt');
  if (!who || !(amt > 0)) {
    return showAddError('Add a name and an amount');
  }
  const date = $input('#o-date').value || clock.today;
  void saveRecord('owed', { id: newId(), who, amt, date, note: textOf('#o-note'), paid: false });
  showAddError('');
  closeAddDialog();
  clearInputs('#o-who', '#o-amt', '#o-note');
  toast(`${who} owes you ${money(amt)}`);
}
function addAccount() {
  const name = textOf('#a-name');
  if (!name) {
    return showAddError('Name the account');
  }
  const type = $select('#a-type').value as AccountType;
  void saveRecord('acct', { id: newId(), name, type, open: numberOf('#a-bal') });
  showAddError('');
  closeAddDialog();
  clearInputs('#a-name', '#a-bal');
  toast(`${name} added`);
}

export function initAddForms() {
  setHtml($('#e-cat'), categoryOptions());
  setHtml($('#a-type'), accountTypeOptions());
  for (const selector of ['#e-rep', '#p-rep']) {
    setHtml($(selector), `<option value="">Just once</option>${frequencyOptions()}`);
  }
  for (const selector of DATE_INPUTS) {
    $input(selector).value = clock.today;
  }
  for (const selector of ['#e-from', '#p-to']) {
    $(selector).addEventListener('change', () => keepChoice($select(selector)));
  }

  $('#e-cat').addEventListener('change', () => {
    hasChosenBucket = true;
    drawDestination();
  });
  $('#e-desc').addEventListener('input', sortByDescription);
  onSubmit('#f-exp', addExpense);

  $('#p-gross').addEventListener('input', onGross);
  $('#p-tax').addEventListener('input', onTax);
  $('#p-net').addEventListener('input', onNet);
  $('#p-last').addEventListener('click', copyLastPaycheck);
  $('#p-rep').addEventListener('change', () => {
    $('#p-rx').hidden = !$select('#p-rep').value;
  });
  onSubmit('#f-pay', addPaycheck);

  $('#a-type').addEventListener('change', () => {
    $('#a-bl').textContent = isOwedType($select('#a-type').value) ? 'Amount owed now' : 'Current balance';
  });
  onSubmit('#f-owed', addIou);
  onSubmit('#f-acct', addAccount);
}
