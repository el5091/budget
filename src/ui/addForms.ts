/* Adding an expense, a paycheck, an IOU or an account. (Stocks are in addStock.ts.) The expense and paycheck forms
   show what is needed; the rest is under "More options" (moreOptions.ts). */
import { keepsOptionsOpen } from '../app/deviceSettings.ts';
import { addRepeating } from '../app/repeating.ts';
import { bucketFor, guessCategory, guessSubcategory, isSortWord } from '../app/sortWords.ts';
import { addDays } from '../lib/dates.ts';
import { $, $input, $select, closest, esc, setHtml } from '../lib/dom.ts';
import { clearInputs, numberOf, onSubmit, textOf } from '../lib/forms.ts';
import { money, moneyWhole, nextDateNote } from '../lib/format.ts';
import { newId, sumBy } from '../lib/numbers.ts';
import { detailedTypeOptions, isOwedType, readDetailedType } from '../model/accountTypes.ts';
import {
  accountName,
  assetAccounts,
  defaultAccountId,
  isRefund,
  liabilityAccounts,
} from '../model/balances.ts';
import { BUCKETS, bucketInfo, categoryInfo, categoryOptions, notARefund } from '../model/buckets.ts';
import { isExtra } from '../model/moneyIn.ts';
import { fillPaycheck, splitAmounts, withSplit } from '../model/paychecks.ts';
import type { PayAmounts } from '../model/paychecks.ts';
import { readDescription } from '../model/quickEntry.ts';
import type { QuickEntry } from '../model/quickEntry.ts';
import { canShare, iousFor, shareOut } from '../model/sharedCosts.ts';
import { FREQUENCIES, frequencyOptions } from '../model/schedule.ts';
import { findSubcategory, isSplitBucket, subcategoriesIn, withSubcategory } from '../model/subcategories.ts';
import { getTargets, isAmountTarget } from '../model/targets.ts';
import type { Category, ExpenseTemplate, Frequency, IsoDate, PaycheckTemplate } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { records, saveRecord, saveRecords } from '../state/records.ts';
import { fillAccountSelect, keepChoice } from './accounts.ts';
import { closeAddDialog, showAddError } from './addDialog.ts';
import { onLockScreen } from './lockScreen.ts';
import { dayName, drawSummary, hasOptionsOpen, onOptionsToggle, showOptions } from './moreOptions.ts';
import { fillPlanSelect, pickedPlan } from './paycheckPlans.ts';
import { PeopleSplit } from './peopleSplit.ts';
import { SplitEditor } from './splitEditor.ts';
import { fillSubcategorySelect } from './subcategorySelect.ts';
import { toast } from './toast.ts';

const DATE_INPUTS = ['#e-date', '#p-date', '#i-date', '#t-date', '#o-date'];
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
  paycheckSplit.drawNote();
  $('#p-last').hidden = !lastPaycheck();
  fillPlanSelect($select('#p-plan'));
  drawDestination();
  drawSubcategory();
  drawExpenseSummary();
  drawPaycheckHint();
}
/** Moves untouched date boxes along at midnight. */
export function followNewDay() {
  for (const selector of DATE_INPUTS) {
    if ($input(selector).value === addDays(clock.today, -1)) {
      $input(selector).value = clock.today;
    }
  }
  if (dateBefore === addDays(clock.today, -1)) {
    dateBefore = clock.today;
  }
  drawExpenseSummary();
  drawPaycheckHint();
}
const repeatNote = (freq: Frequency, next: IsoDate | null) =>
  `repeats ${FREQUENCIES[freq].name.toLowerCase()}${nextDateNote(next)}`;

/* ---- Expense ---- */

/** What the description says: its name, and what was typed along with it. */
const NOTHING_READ: QuickEntry = {
  desc: '',
  amount: null,
  date: null,
  from: null,
  isRefund: false,
  isSure: false,
};
let reading = NOTHING_READ;
/** What was read before the box was tidied down to the name. */
let taken = NOTHING_READ;

let hasChosenBucket = false;
/** Whether the description told which kind it is. */
let hasGuessedBucket = false;
/** Whether the kind was chosen by answering "need or want". */
let hasAnswered = false;
let hasChosenSubcategory = false;
/** The bucket the destination was last offered for: a new bucket gets a new suggestion. */
let destinationFor = '';

/** Keeps a category picked by hand while the bucket has it; otherwise suggests one. */
function drawSubcategory() {
  const select = $select('#e-sub');
  const bucket = $select('#e-cat').value;
  const isKept =
    hasChosenSubcategory && (!select.value || subcategoriesIn(bucket).some((s) => s.name === select.value));
  hasChosenSubcategory = isKept;
  const description = reading.desc;
  const guess = description ? guessSubcategory(description, bucket) : '';
  fillSubcategorySelect(select, bucket, isKept ? select.value : guess);
  followCategoryAccount();
}
/** Whether the account shown is the category's usual one. */
let isCategoryAccount = false;
/** The account a category is usually paid from, unless one was chosen by hand. */
function followCategoryAccount() {
  const account = $select('#e-from');
  const usual = findSubcategory($select('#e-sub').value)?.from;
  if (byHand.has('e-from')) {
    return;
  }
  if (usual && [...account.options].some((o) => o.value === usual)) {
    fromBefore ??= account.value;
    account.value = usual;
    isCategoryAccount = true;
  } else if (isCategoryAccount) {
    account.value = fromBefore ?? '';
    isCategoryAccount = false;
  }
}
function onSubcategoryChosen() {
  hasChosenSubcategory = true;
  const bucket = $select('#e-cat').value as Category;
  const tied = bucketFor($select('#e-sub').value, bucket);
  if (tied !== bucket) {
    $select('#e-cat').value = tied;
    hasChosenBucket = true;
    $('#e-hint').textContent = '';
    drawDestination();
  }
  followCategoryAccount();
}

/** A bill that varies is asked about each time, so its amount is optional. */
const isAskedEachTime = () => !$('#e-rx').hidden && $input('#e-vary').checked;
const people = new PeopleSplit('#e-ppl', () => numberOf('#e-amt'));
/** Only what was bought can be shared, not a refund or a transfer. */
function drawSharing() {
  const isPossible = !isRefundTicked() && canShare({ cat: $select('#e-cat').value as Category, amt: 1 });
  $('#e-shw').hidden = !isPossible;
  $('#e-ppl').hidden = !isShared();
  people.drawNote();
}
const isShared = () => !$('#e-shw').hidden && $input('#e-sh').checked;

function drawRepeat() {
  $('#e-rx').hidden = isRefundTicked() || !$select('#e-rep').value;
  $('#e-aml').textContent = isAskedEachTime() ? 'Amount (optional)' : 'Amount';
}

const isRefundTicked = () => $input('#e-back').checked;
function drawRefund() {
  const isBack = isRefundTicked();
  $('#e-frl').textContent = isBack ? 'Paid back to' : 'Paid from';
  $('#e-repw').hidden = isBack;
  drawRepeat();
  $('#e-go').textContent = isBack ? 'Add refund' : 'Add expense';
  drawDestination();
}

/** The account the same expense went to the last time. */
let pastTo = '';
/** Loans are paid down this way. Card payments are transfers, so cards alone do not ask for it. */
const canPayDown = () =>
  liabilityAccounts().some((a) => a.type === 'loan' || a.id === pastTo || a.id === $select('#e-to').value);

/** Which accounts the money can go to, and what that means, for the chosen bucket. */
function destinationChoices(category: string) {
  const cards = liabilityAccounts();
  const into = bucketInfo(category)?.accountType;
  if (!records.acct.length) {
    return null;
  }
  if (into) {
    const suggested = records.acct.find((a) => a.type === into)?.id;
    return { label: 'Goes into', accounts: records.acct, empty: 'Not tracked', suggested };
  }
  if (category === 'xfer') {
    return { label: 'Goes into', accounts: records.acct, empty: 'Not tracked' };
  }
  return canPayDown() ? { label: 'Pays off (optional)', accounts: cards, empty: 'Nothing' } : null;
}
function drawDestination() {
  const category = $select('#e-cat').value;
  const select = $select('#e-to');
  const isBack = isRefundTicked();
  $('#e-nr').textContent = isBack && bucketInfo(category)?.accountType ? notARefund('use Transfer') : '';
  const choices = isBack ? null : destinationChoices(category);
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

/** Saving or moving money is never left over from the last entry or an earlier guess. */
function forgetBucket() {
  const select = $select('#e-cat');
  if (!isSplitBucket(select.value)) {
    select.selectedIndex = 0;
  }
}
function sortByDescription() {
  sortIntoBucket();
  drawSubcategory();
}
function sortIntoBucket() {
  const description = reading.desc;
  const hint = $('#e-hint');
  const past = description ? findPast(description) : undefined;
  const guess = past ? null : guessCategory(description);
  if (past) {
    $input('#e-amt').value ||= String(past.amt);
    if (past.from && !byHand.has('e-from')) {
      $select('#e-from').value = past.from;
      isCategoryAccount = false;
    }
  }
  if (pastTo && !byHand.has('e-to')) {
    $select('#e-to').value = '';
  }
  pastTo = past?.to ?? '';
  const likely = past?.cat ?? guess?.category;
  const from = likely ?? ($select('#e-cat').value as Category);
  const sub = description && !guess?.isOwn ? guessSubcategory(description, from, '', true) : '';
  const isTied = !!findSubcategory(sub)?.only && isSplitBucket(from);
  const category = isTied ? bucketFor(sub, from) : likely;
  hasGuessedBucket = !!category;
  if (!category || hasChosenBucket) {
    hint.textContent = '';
    if (!hasChosenBucket) {
      forgetBucket();
    }
    drawDestination();
    return;
  }
  $select('#e-cat').value = category;
  drawDestination();
  if (past?.to && !byHand.has('e-to')) {
    $select('#e-to').value = past.to;
  }
  const reason = isTied
    ? `${sub} always counts there`
    : past
      ? 'matched your past entry'
      : `keyword “${guess!.word}”`;
  hint.innerHTML = `Auto-sorted into <b>${categoryInfo(category).name}</b> — ${esc(reason)}`;
}

/** The account and day chosen before the description named another one. */
let fromBefore: string | null = null;
let dateBefore: string | null = null;
/** Boxes filled in by hand, which the description then leaves alone. */
const byHand = new Set<string>();
const findPast = (name: string) =>
  records.exp.findLast((e) => !isRefund(e) && e.desc.toLowerCase() === name.toLowerCase());
const isKnown = (name: string) => !!findPast(name) || isSortWord(name);

/** Fills in the form from the description. What it does not say goes back to how it starts. */
function readName() {
  const typed = textOf('#e-desc');
  if (!typed) {
    taken = NOTHING_READ;
    if (hasAnswered) {
      hasAnswered = hasChosenBucket = false; // it was about that name
    }
  }
  const given = {
    amount: byHand.has('e-amt'),
    date: byHand.has('e-date'),
    from: byHand.has('e-from'),
    isRefund: byHand.has('e-back'),
  };
  reading = readDescription(typed, clock.today, records.acct, { isKnown, given });
  const amount = reading.amount ?? taken.amount;
  const from = reading.from ?? taken.from;
  if (!given.amount) {
    $input('#e-amt').value = amount ? String(amount) : '';
  }
  if (!given.date) {
    dateBefore ??= $input('#e-date').value;
    $input('#e-date').value = reading.date ?? taken.date ?? dateBefore;
  }
  if (!given.from) {
    $select('#e-from').value = fromBefore ??= $select('#e-from').value;
  }
  if (!given.isRefund) {
    $input('#e-back').checked = reading.isRefund || taken.isRefund;
  }
  drawRefund();
  sortByDescription();
  if (from && !given.from) {
    $select('#e-from').value = from;
  }
  drawExpenseSummary();
}
const hasRead = () => !!(reading.amount || reading.date || reading.from || reading.isRefund);
/** The name as it will be saved: without what was read from it, and spelled as before. */
const nameToSave = () => (hasRead() ? (findPast(reading.desc)?.desc ?? reading.desc) : textOf('#e-desc'));
/** On leaving the box, only the name stays in it. */
function tidyName() {
  if (!hasRead()) {
    return;
  }
  const desc = nameToSave();
  taken = {
    ...reading,
    amount: reading.amount ?? taken.amount,
    date: reading.date ?? taken.date,
    from: reading.from ?? taken.from,
    isRefund: reading.isRefund || taken.isRefund,
  };
  reading = { ...NOTHING_READ, desc };
  $input('#e-desc').value = desc;
  drawExpenseSummary();
}

/** Nothing tells which kind it is, and nobody has chosen. With the options open, the list shows it. */
const isKindMissing = () =>
  !hasOptionsOpen('exp') && !!reading.desc && !hasChosenBucket && !hasChosenSubcategory && !hasGuessedBucket;
function chooseKind(kind: string) {
  hasAnswered = hasChosenBucket = true;
  $select('#e-cat').value = kind;
  drawDestination();
  drawSubcategory();
  drawExpenseSummary();
  showAddError('');
  $('#f-exp [data-chg]').focus();
}

/** Who shares it: a name, or how many. */
function sharedWith() {
  const names = people.read().map((person) => person.who);
  return names.length === 1 && names[0] ? names[0] : String(names.length);
}
function drawExpenseSummary() {
  drawSharing();
  $('#e-ask').hidden = !isKindMissing();
  const isBack = isRefundTicked();
  const from = accountName($select('#e-from').value);
  const to = $('#e-tow').hidden ? '' : accountName($select('#e-to').value);
  const isInto = bucketInfo($select('#e-cat').value)?.accountType || $select('#e-cat').value === 'xfer';
  const repeats = isBack ? '' : ($select('#e-rep').value as Frequency | '');
  const kind = isKindMissing() ? '' : categoryInfo($select('#e-cat').value).name;
  const main = [hasRead() && nameToSave(), kind, kind && $select('#e-sub').value];
  drawSummary('exp', reading.desc ? main.filter(Boolean).join(' · ') : '', [
    isBack && 'refund',
    dayName($input('#e-date').value || clock.today),
    from && `${isBack ? 'back to' : 'from'} ${from}`,
    to && `${isInto ? 'into' : 'payment on'} ${to}`,
    repeats && FREQUENCIES[repeats].name.toLowerCase(),
    isAskedEachTime() && 'amount asked each time',
    isShared() && `split with ${sharedWith()}`,
  ]);
}

function onFormChange({ target }: Event) {
  const box = target as HTMLInputElement;
  if (box.id === 'e-desc') {
    return;
  }
  if (box.value || box.tagName === 'SELECT') {
    byHand.add(box.id);
  } else {
    byHand.delete(box.id);
  }
  drawExpenseSummary();
}
/** Back to an empty form. A date chosen by hand can stay, for logging several from one day. */
function resetExpenseForm({ keepsDate }: { keepsDate: boolean }) {
  if (!keepsDate) {
    $input('#e-date').value = clock.today;
  }
  clearInputs('#e-desc', '#e-amt', '#e-rep');
  $('#e-hint').textContent = '';
  if (fromBefore !== null) {
    $select('#e-from').value = fromBefore;
  }
  fromBefore = dateBefore = null;
  reading = taken = NOTHING_READ;
  pastTo = '';
  $select('#e-to').value = '';
  byHand.clear();
  hasChosenBucket = hasGuessedBucket = hasAnswered = false;
  hasChosenSubcategory = isCategoryAccount = false;
  destinationFor = '';
  $input('#e-back').checked = $input('#e-vary').checked = $input('#e-sh').checked = false;
  people.reset();
  forgetBucket();
  drawRefund();
  drawSubcategory();
  drawExpenseSummary();
}

/** Says what is missing, and goes to the box it belongs in. */
function askFor(problem: string, selector: string) {
  showAddError(problem);
  $(selector).focus();
}
async function addExpense() {
  tidyName();
  const isBack = isRefundTicked();
  const size = numberOf('#e-amt');
  const template: ExpenseTemplate = {
    desc: textOf('#e-desc'),
    amt: isBack ? -size : size,
    cat: $select('#e-cat').value as Category,
    ...withSubcategory($select('#e-sub').value),
    from: $select('#e-from').value,
    to: $('#e-tow').hidden ? '' : $select('#e-to').value,
  };
  const vary = isAskedEachTime();
  if (!template.desc || !(size > 0 || (vary && size === 0))) {
    const problem = vary ? 'Add a description' : 'Add a description and an amount';
    return askFor(problem, template.desc ? '#e-amt' : '#e-desc');
  }
  if (isKindMissing()) {
    return askFor('Choose need or want first.', '#e-ask button');
  }
  const shared = isShared() ? people.read() : [];
  const problem = isShared() ? people.problem() : '';
  if (problem) {
    showOptions('exp', true);
    return showAddError(problem);
  }
  const date = $input('#e-date').value || clock.today;
  const repeats = isBack ? '' : ($select('#e-rep').value as Frequency | '');
  closeAddDialog();
  showAddError('');
  resetExpenseForm({ keepsDate: keepsOptionsOpen('exp') && byHand.has('e-date') });
  if (repeats) {
    const next = await addRepeating(repeats, date, {
      kind: 'exp',
      t: template,
      ...(vary ? { vary } : {}),
      ...(shared.length ? { share: shared } : {}),
    });
    toast(`${template.desc} ${repeatNote(repeats, next)}`);
  } else {
    const expense = { id: newId(), date, ...template };
    void saveRecords([
      { collection: 'exp', record: expense },
      ...iousFor(expense, shared, newId).map((record) => ({ collection: 'owed' as const, record })),
    ]);
    if (shared.length) {
      const { parts, own } = shareOut(size, shared);
      const whom = shared.length === 1 ? `${shared[0]!.who} owes` : `${shared.length} people owe`;
      toast(`${whom} you ${money(sumBy(parts, (x) => x))} · your share is ${money(own)}`);
      return;
    }
    const { name } = categoryInfo(template.cat);
    toast(isBack ? `${money(size)} back, taken off ${name}` : `Added ${money(size)} to ${name}`);
  }
}

/* ---- Paycheck: gross, taxes, deductions and take-home fill each other in ---- */

/** Which of the two the person typed; the other one follows. */
let known: 'tax' | 'net' | null = null;
const PAY_BOXES = { gross: '#p-gross', tax: '#p-tax', ded: '#p-ded', net: '#p-net' } as const;
const payAmounts = (): PayAmounts => ({
  gross: numberOf(PAY_BOXES.gross),
  tax: numberOf(PAY_BOXES.tax),
  ded: numberOf(PAY_BOXES.ded),
  net: numberOf(PAY_BOXES.net),
});

/** Names what is filled in under the options, so that nothing is saved unseen. */
function drawPaycheckSummary() {
  const { gross, tax, ded } = payAmounts();
  const to = accountName($select('#p-to').value);
  const parts = paycheckSplit.read().length;
  const plan = $select('#p-plan');
  const repeats = $select('#p-rep').value as Frequency | '';
  drawSummary('pay', '', [
    dayName($input('#p-date').value || clock.today),
    to && `into ${to}`,
    parts > 0 && `split between ${parts + 1} accounts`,
    gross > 0 && `${money(gross)} before taxes`,
    gross > 0 && tax > 0 && `${money(tax)} taxes`,
    gross > 0 && ded > 0 && `${money(ded)} taken out`,
    plan.selectedIndex > 0 && `plan: ${plan.selectedOptions[0]!.text}`,
    repeats && FREQUENCIES[repeats].name.toLowerCase(),
    repeats && $input('#p-vary').checked && 'amount asked each payday',
    repeats && !$input('#p-adj').checked && 'also on weekends and holidays',
  ]);
}
function drawPaycheckHint() {
  paycheckSplit.drawNote();
  drawPaycheckSummary();
  const { gross, tax, net } = payAmounts();
  const targets = getTargets();
  const plan = pickedPlan($select('#p-plan'), net);
  if (!gross && !net) {
    $('#p-hint').textContent =
      'Enter your pay before taxes, and either taxes or take-home. The other fills itself. Sums like 1200+350 work too.';
    return;
  }
  const rate = gross ? `Tax rate <b>${((tax / gross) * 100).toFixed(1)}%</b> · ` : '';
  const shares = BUCKETS.map(({ key, name }) =>
    plan
      ? `${name} ${moneyWhole(plan[key])}`
      : isAmountTarget(targets, key)
        ? `${name} ${moneyWhole(targets[key])} a month`
        : `${name} ${moneyWhole((net * targets[key]) / 100)}`,
  );
  $('#p-hint').innerHTML = `${rate}Your plan for this check: ${shares.join(' · ')}`;
}
function onPayInput(changed: keyof PayAmounts) {
  if (changed === 'tax' || changed === 'net') {
    known = $input(PAY_BOXES[changed]).value ? changed : null;
  }
  const filled = fillPaycheck(changed, payAmounts(), known);
  for (const [name, value] of Object.entries(filled ?? {})) {
    $input(PAY_BOXES[name as keyof PayAmounts]).value = String(value);
  }
  drawPaycheckHint();
}
const lastPaycheck = () =>
  records.pay.filter((p) => !isExtra(p)).sort((a, b) => b.date.localeCompare(a.date))[0];
function copyLastPaycheck() {
  const last = lastPaycheck();
  if (!last) {
    return;
  }
  $input('#p-src').value = last.src;
  $input('#p-gross').value = String(last.gross);
  $input('#p-tax').value = String(last.tax);
  $input('#p-ded').value = last.ded ? String(last.ded) : '';
  $input('#p-net').value = String(last.net);
  if (last.to) {
    $select('#p-to').value = last.to;
  }
  known = 'net';
  paycheckSplit.load(last.split);
  drawPaycheckHint();
}

function paycheckProblem(gross: number, ded: number, net: number) {
  if (!(net > 0)) {
    return 'Add at least a take-home amount';
  }
  if (gross && net + ded > gross + 0.005) {
    return 'Take-home and the other amounts taken out add up to more than your pay before taxes.';
  }
  return paycheckSplit.problem(net);
}
async function addPaycheck() {
  const { gross, tax, ded, net } = payAmounts();
  const problem = paycheckProblem(gross, ded, net);
  if (problem) {
    if (!(net > 0)) {
      return askFor(problem, '#p-net');
    }
    showOptions('pay', true);
    return showAddError(problem);
  }
  const date = $input('#p-date').value || clock.today;
  const repeats = $select('#p-rep').value as Frequency | '';
  const split = paycheckSplit.read();
  const plan = pickedPlan($select('#p-plan'), net);
  const template: PaycheckTemplate = {
    src: textOf('#p-src'),
    gross: gross || net,
    tax: gross ? tax : 0,
    ...(gross && ded ? { ded } : {}),
    net,
    to: $select('#p-to').value,
    ...withSplit(repeats ? split : splitAmounts(split, net)), // a rule keeps its percentages
    ...(plan ? { plan } : {}),
  };
  const vary = $input('#p-vary').checked;
  const adj = $input('#p-adj').checked;
  showAddError('');
  closeAddDialog();
  clearInputs(...Object.values(PAY_BOXES), '#p-rep', '#p-plan');
  if (!keepsOptionsOpen('pay')) {
    $input('#p-date').value = clock.today;
  }
  known = null;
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
  void saveRecord('acct', {
    id: newId(),
    name,
    ...readDetailedType($select('#a-type').value),
    open: numberOf('#a-bal'),
  });
  showAddError('');
  closeAddDialog();
  clearInputs('#a-name', '#a-bal');
  toast(`${name} added`);
}

export function initAddForms() {
  $('#p-where').innerHTML = paycheckSplit.html();
  setHtml($('#e-cat'), categoryOptions());
  setHtml($('#a-type'), detailedTypeOptions());
  for (const selector of ['#e-rep', '#p-rep', '#i-rep', '#t-rep']) {
    setHtml($(selector), `<option value="">Just once</option>${frequencyOptions()}`);
  }
  for (const selector of DATE_INPUTS) {
    $input(selector).value = clock.today;
  }
  for (const type of ['input', 'change', 'click']) {
    $('#f-pay').addEventListener(type, drawPaycheckSummary);
  }
  onOptionsToggle('exp', drawExpenseSummary);
  onOptionsToggle('pay', drawPaycheckSummary);
  $('#e-ask').addEventListener('click', (event) => {
    const kind = closest(event, '[data-kind]')?.dataset.kind;
    if (kind) {
      chooseKind(kind);
    }
  });
  $('#e-ppl').addEventListener('click', drawExpenseSummary);
  $('#e-from').addEventListener('change', () => {
    fromBefore = null;
  });
  for (const selector of ['#e-from', '#p-to']) {
    $(selector).addEventListener('change', () => keepChoice($select(selector)));
  }

  $('#e-cat').addEventListener('change', () => {
    hasChosenBucket = true;
    drawDestination();
    drawSubcategory();
  });
  $('#e-sub').addEventListener('change', onSubcategoryChosen);
  people.init();
  people.reset();
  $('#e-back').addEventListener('change', drawRefund);
  $('#e-desc').addEventListener('input', readName);
  $('#e-desc').addEventListener('change', tidyName);
  for (const type of ['input', 'change']) {
    $('#f-exp').addEventListener(type, onFormChange);
  }
  onLockScreen(() => resetExpenseForm({ keepsDate: false }));
  onSubmit('#f-exp', addExpense, showAddError);

  for (const name of Object.keys(PAY_BOXES) as (keyof PayAmounts)[]) {
    $(PAY_BOXES[name]).addEventListener('input', () => onPayInput(name));
  }
  $('#p-last').addEventListener('click', copyLastPaycheck);
  $('#e-rep').addEventListener('change', drawRepeat);
  $('#e-vary').addEventListener('change', drawRepeat);
  $('#p-plan').addEventListener('change', drawPaycheckHint);
  $('#p-rep').addEventListener('change', () => {
    $('#p-rx').hidden = !$select('#p-rep').value;
  });
  onSubmit('#f-pay', addPaycheck, showAddError);

  $('#a-type').addEventListener('change', () => {
    $('#a-bl').textContent = isOwedType($select('#a-type').value) ? 'Amount owed now' : 'Current balance';
  });
  onSubmit('#f-owed', addIou, showAddError);
  onSubmit('#f-acct', addAccount, showAddError);
}
