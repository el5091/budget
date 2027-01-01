/* Adding an expense, a paycheck, an IOU or an account. (Stocks are in addStock.ts.) */
import { addRepeating } from '../app/repeating.ts';
import { bucketFor, guessCategory, guessSubcategory } from '../app/sortWords.ts';
import { addDays, longDate } from '../lib/dates.ts';
import { $, $input, $select, esc, setHtml } from '../lib/dom.ts';
import { clearInputs, numberOf, onSubmit, textOf } from '../lib/forms.ts';
import { money, moneyWhole, nextDateNote } from '../lib/format.ts';
import { newId, sumBy } from '../lib/numbers.ts';
import { detailedTypeOptions, isOwedType, readDetailedType } from '../model/accountTypes.ts';
import { assetAccounts, defaultAccountId, isRefund, liabilityAccounts } from '../model/balances.ts';
import { BUCKETS, bucketInfo, categoryInfo, categoryOptions, notARefund } from '../model/buckets.ts';
import { isExtra } from '../model/moneyIn.ts';
import { fillPaycheck, splitAmounts, withSplit } from '../model/paychecks.ts';
import type { PayAmounts } from '../model/paychecks.ts';
import { readQuickEntry } from '../model/quickEntry.ts';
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
  const description = textOf('#e-desc');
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

function sortByDescription() {
  sortIntoBucket();
  drawSubcategory();
}
function sortIntoBucket() {
  const description = textOf('#e-desc');
  const hint = $('#e-hint');
  const lower = description.toLowerCase();
  const past = description
    ? records.exp.findLast((e) => !isRefund(e) && e.desc.toLowerCase() === lower)
    : undefined;
  const guess = past ? null : guessCategory(description);
  if (past) {
    $input('#e-amt').value ||= String(past.amt);
    if (past.from && !byHand.has('e-from')) {
      $select('#e-from').value = past.from;
      isCategoryAccount = false;
    }
  }
  const likely = past?.cat ?? guess?.category;
  const from = likely ?? ($select('#e-cat').value as Category);
  const sub = description && !guess?.isOwn ? guessSubcategory(description, from, '', true) : '';
  const isTied = !!findSubcategory(sub)?.only && isSplitBucket(from);
  const category = isTied ? bucketFor(sub, from) : likely;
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
  const reason = isTied
    ? `${sub} always counts there`
    : past
      ? 'matched your past entry'
      : `keyword “${guess!.word}”`;
  hint.innerHTML = `Auto-sorted into <b>${categoryInfo(category).name}</b> — ${esc(reason)}`;
}

/** The account chosen before the line named another one. */
let fromBefore: string | null = null;
/** Boxes filled in by hand, which the line then leaves alone. */
const byHand = new Set<string>();
/** Fills in the form from the line at the top. What the line does not say goes back to how it starts. */
function readLine() {
  const line = textOf('#e-quick');
  const { desc, amount, date, from, isRefund: isBack } = readQuickEntry(line, clock.today, records.acct);
  const past = records.exp.findLast((e) => e.desc.toLowerCase() === desc.toLowerCase());
  const account = $select('#e-from');
  if (!byHand.has('e-from')) {
    account.value = fromBefore ??= account.value;
  }
  const fill = (id: string, value: string) => {
    if (!byHand.has(id)) {
      $input(`#${id}`).value = value;
    }
  };
  fill('e-desc', past?.desc ?? desc);
  fill('e-amt', amount ? String(amount) : '');
  fill('e-date', date ?? clock.today);
  if (!byHand.has('e-back')) {
    $input('#e-back').checked = isBack;
  }
  drawRefund();
  sortByDescription();
  if (from && !byHand.has('e-from')) {
    account.value = from;
  }
  drawLine();
}
/** Says what will be saved, since a phone's keyboard covers the form. */
function drawLine() {
  const chosen = (selector: string) => $select(selector).selectedOptions[0]?.text ?? '';
  const amount = numberOf('#e-amt');
  const isBack = isRefundTicked();
  const from = $select('#e-from').value && `${isBack ? 'back to' : 'from'} ${chosen('#e-from')}`;
  const parts = [
    amount > 0 ? money(amount) : 'no amount yet',
    isBack && 'refund',
    longDate($input('#e-date').value || clock.today),
    $select('#e-sub').value || categoryInfo($select('#e-cat').value).name,
    from,
  ];
  drawSharing();
  const name = textOf('#e-desc');
  $('#e-qs').innerHTML = textOf('#e-quick')
    ? `<b>${esc(name || 'What was it for?')}</b> ${esc(parts.filter(Boolean).join(' · '))}`
    : '';
}

function onFormChange({ target }: Event) {
  const box = target as HTMLInputElement;
  if (box.id === 'e-quick') {
    return;
  }
  if (box.value || box.tagName === 'SELECT') {
    byHand.add(box.id);
  } else {
    byHand.delete(box.id);
  }
  drawLine();
}
/** Back to an empty form. A date chosen by hand can stay, for logging several from one day. */
function resetExpenseForm({ keepsDate }: { keepsDate: boolean }) {
  if (!keepsDate) {
    $input('#e-date').value = clock.today;
  }
  clearInputs('#e-quick', '#e-desc', '#e-amt', '#e-rep');
  $('#e-hint').textContent = '';
  if (fromBefore !== null) {
    $select('#e-from').value = fromBefore;
  }
  fromBefore = null;
  byHand.clear();
  hasChosenBucket = hasChosenSubcategory = isCategoryAccount = false;
  destinationFor = '';
  $input('#e-back').checked = $input('#e-vary').checked = $input('#e-sh').checked = false;
  people.reset();
  drawRefund();
  drawSubcategory();
  drawLine();
}

async function addExpense() {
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
    return showAddError(vary ? 'Add a description' : 'Add a description and an amount');
  }
  const shared = isShared() ? people.read() : [];
  const problem = isShared() ? people.problem() : '';
  if (problem) {
    return showAddError(problem);
  }
  const date = $input('#e-date').value || clock.today;
  const repeats = isBack ? '' : ($select('#e-rep').value as Frequency | '');
  closeAddDialog();
  showAddError('');
  resetExpenseForm({ keepsDate: !textOf('#e-quick') });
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

function drawPaycheckHint() {
  paycheckSplit.drawNote();
  const { gross, tax, net } = payAmounts();
  const targets = getTargets();
  const plan = pickedPlan($select('#p-plan'), net);
  if (!gross && !net) {
    $('#p-hint').textContent =
      'Enter gross plus either taxes or take-home — the other fills itself. Sums like 1200+350 work too.';
    return;
  }
  const rate = gross ? `Tax rate <b>${((tax / gross) * 100).toFixed(1)}%</b> · ` : '';
  const shares = BUCKETS.map(({ key, name }) =>
    plan
      ? `${name} ${moneyWhole(plan[key])}`
      : isAmountTarget(targets, key)
        ? `${name} ${moneyWhole(targets[key])}/mo flat`
        : `${name} ${moneyWhole((net * targets[key]) / 100)}`,
  );
  $('#p-hint').innerHTML = `${rate}Targets from this check: ${shares.join(' · ')}`;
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
    return 'Take-home and deductions add up to more than gross.';
  }
  return paycheckSplit.problem(net);
}
async function addPaycheck() {
  const { gross, tax, ded, net } = payAmounts();
  const problem = paycheckProblem(gross, ded, net);
  if (problem) {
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
  $('#e-quick').addEventListener('input', readLine);
  $('#e-desc').addEventListener('input', sortByDescription);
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
