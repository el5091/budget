/* Importing a bank's CSV file or PDF statement: choose the file, look over what was found, save. The file is read on this
   device and never sent anywhere. */
import { allWaiting } from '../app/repeating.ts';
import { isPdf, readPdfStatement, stopReading } from '../app/pdfFile.ts';
import type { PdfProblem } from '../app/pdfFile.ts';
import { bucketFor, guessBankCategory, subcategoryGuesser } from '../app/sortWords.ts';
import { monthOf, shortDate, yearOf } from '../lib/dates.ts';
import {
  $,
  $button,
  $dialog,
  $input,
  $select,
  accountOptions,
  closest,
  optionHtml,
  esc,
  pressOnly,
  setHtml,
} from '../lib/dom.ts';
import { clearInputs, whileBusy } from '../lib/forms.ts';
import { money, plural, spentMoney } from '../lib/format.ts';
import { newId, roundCents, sumBy } from '../lib/numbers.ts';
import { isLiability } from '../model/accountTypes.ts';
import { balanceOf, defaultAccountId, findAccount, isRefund, liabilityAccounts } from '../model/balances.ts';
import { isSpendingPositive, readBankFile } from '../model/bankFile.ts';
import type { BankFile, BankRow } from '../model/bankFile.ts';
import {
  entryFor,
  guessSource,
  incomeKind,
  isSameButAmount,
  isSameIncome,
  namedAccounts,
} from '../model/bankIncome.ts';
import type { Income, IncomeKind, NewEntry, SavedAs } from '../model/bankIncome.ts';
import {
  findLogged,
  isNearby,
  isSameShop,
  loggedFor,
  pastExpense,
  refundChance,
  shopKey,
  tidyDescription,
} from '../model/bankMatch.ts';
import type { Logged } from '../model/bankMatch.ts';
import { CATEGORIES, bucketInfo, categoryOptions } from '../model/buckets.ts';
import { isExtra, nameOfPay, startsPlanned } from '../model/moneyIn.ts';
import { newestFirst } from '../model/order.ts';
import { amountPaidTo, paidAccountIds } from '../model/paychecks.ts';
import { entryIdFor, paydayFor } from '../model/schedule.ts';
import type { Statement } from '../model/statement.ts';
import {
  findSubcategory,
  isSplitBucket,
  subcategoriesIn,
  subcategoryName,
  withSubcategory,
} from '../model/subcategories.ts';
import type { Account, Category, Expense, IsoDate } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { deleteRecords, records, saveRecords } from '../state/records.ts';
import { closeAddDialog } from './addDialog.ts';
import { onLockScreen } from './lockScreen.ts';
import { goTo } from './router.ts';
import { subcategoryOptions } from './subcategorySelect.ts';
import { toast } from './toast.ts';

const MAX_BYTES = 5_000_000;
const MAX_PDF_BYTES = 25_000_000;
const MAX_ROWS = 2000;

type Group = 'unsure' | 'sorted' | 'in' | 'moved' | 'back' | 'logged';
const GROUPS: { key: Group; title: string; hint?: string }[] = [
  { key: 'unsure', title: 'Check these', hint: 'Not sure where these go, so they start as Wants.' },
  { key: 'sorted', title: 'Sorted for you' },
  {
    key: 'in',
    title: 'Money in',
    hint: 'Pay, interest and anything else that came into this account. A paycheck is added with its take-home only.',
  },
  {
    key: 'moved',
    title: 'From your other accounts',
    hint: 'Moving your own money is neither income nor spending. Choose the account it came from.',
  },
  {
    key: 'back',
    title: 'Money back',
    hint: 'A refund lowers what you spent. Tick only real refunds, not card payments or pay.',
  },
  { key: 'logged', title: 'Already logged' },
];
interface Item {
  /** The line as an expense; money in is below zero, like a refund. */
  expense: Expense;
  /** For money in: what to save it as. */
  income: Income | null;
  shop: string;
  /** What the bank calls this kind of purchase. */
  kind: string;
  group: Group;
  note: string;
  isChosen: boolean;
  /** Sorted by the person, so choices for the same shop leave it alone. */
  isByHand: boolean;
  isSubByHand: boolean;
}

const NO_CSV =
  'No transactions found. Choose the CSV file from your bank: it needs a date, a description and an amount on each line.';
const PDF_PROBLEMS: Record<PdfProblem, string> = {
  'no-reader': 'The PDF reader could not load. Check your connection and try again, or use a CSV file.',
  locked: 'This PDF needs a password to open. Use a copy without one, or a CSV file.',
  'too-long': 'This PDF has more than 100 pages. Use a shorter statement, or a CSV file.',
  damaged: 'This PDF could not be read. Download it again, or use a CSV file.',
  picture:
    'This PDF is a picture, so there is no text to read. Download the statement from your bank’s website, or use a CSV file.',
  'nothing-found': 'No transactions found in this PDF. Try the CSV file from your bank’s website.',
};

let file: BankFile | null = null;
/** What a PDF statement says about itself; null for a CSV file. */
let statement: Statement | null = null;
let isSwapped = false;
let items: Item[] = [];
/** Whether the account's balance already counts these expenses. The person has to say. */
let isCounted: boolean | null = null;

const accountId = () => $select('#im-a').value;
const chosenItems = () => items.filter((item) => item.isChosen);
const showError = (text: string) => {
  $('#im-e').textContent = text;
};

/** The account a transfer or saving most likely went to. */
function guessDestination(category: Category, desc: string, from: string) {
  const others = records.acct.filter((a) => a.id !== from);
  const into = bucketInfo(category)?.accountType;
  if (into) {
    return others.find((a) => a.type === into)?.id ?? '';
  }
  if (category !== 'xfer') {
    return '';
  }
  const named = namedAccounts(desc, others);
  const cards = liabilityAccounts().filter((a) => a.type === 'credit' && a.id !== from);
  const likely = named.length ? named : /\b(card|crd)\b/i.test(desc) ? cards : [];
  return likely.length === 1 ? likely[0]!.id : '';
}

/** What you filed the same shop under, unless you removed that category since. */
function pastSubcategory(past: Expense | undefined) {
  const name = past ? subcategoryName(past) : '';
  return findSubcategory(name) ? name : '';
}

/** Money in that is not a refund: what it is, going by the last one like it, a repeating entry, or its text. */
function readIncome(row: BankRow, kind: IncomeKind, account: Account | undefined) {
  const shop = shopKey(row.desc);
  const isAlike = (name: string) => isSameShop(shop, shopKey(name));
  const waiting = allWaiting('pay').find(
    ({ rule, scheduled }) =>
      paidAccountIds(rule.t).includes(account?.id ?? '') &&
      isNearby(paydayFor(rule, scheduled), row.date) &&
      isSameIncome(row, kind, rule.t.src, !isExtra(rule.t)) &&
      !items.some((item) => item.income?.answers?.id === entryIdFor(rule, scheduled)),
  );
  if (waiting) {
    const { rule, scheduled } = waiting;
    const income: Income = {
      as: rule.t.extra ?? 'pay',
      source: '',
      ...(rule.t.split ? {} : { answers: { rule, id: entryIdFor(rule, scheduled) } }),
    };
    const note = rule.t.split
      ? 'part of a split paycheck, so enter it on Overview'
      : 'you were asked for this';
    return { income, name: nameOfPay(rule.t), note, isSure: !rule.t.split };
  }
  const moved = records.exp.findLast((e) => e.to && e.to === account?.id && e.from && isAlike(e.desc));
  if (moved && kind !== 'pay' && kind !== 'interest' && findAccount(moved.from)) {
    return { income: { as: 'move', source: moved.from } as Income, note: 'like last time', isSure: true };
  }
  const past = kind === 'move' ? undefined : records.pay.findLast((p) => isAlike(p.src));
  if (past) {
    return {
      income: { as: past.extra ?? 'pay', source: '' } as Income,
      note: 'like last time',
      isSure: true,
    };
  }
  if (kind === 'move') {
    const source = guessSource(row.desc, account, records.acct);
    const note = source ? '' : 'choose where it came from to add it';
    return { income: { as: 'move', source } as Income, note, isSure: !!source };
  }
  const as = kind === 'pay' ? 'pay' : startsPlanned(account) ? 'plan' : 'kept';
  return { income: { as, source: '' } as Income, note: '', isSure: true };
}

function buildItems() {
  if (!file) {
    return;
  }
  const from = accountId();
  const account = findAccount(from);
  const isOwed = !!account && isLiability(account);
  const isOutPositive = isSpendingPositive(file, isOwed) !== isSwapped;
  const rows = file.rows.map((row) => ({ ...row, amount: isOutPositive ? row.amount : -row.amount }));
  const paid = records.exp.filter((e) => !isRefund(e) && e.cat !== 'xfer').map((e) => e.desc);
  const spent = rows.filter((row) => row.amount > 0).map((row) => row.desc);
  const shops = [...new Set([...spent, ...paid].map(shopKey))];
  const earned = records.pay.filter(isExtra).map((p) => shopKey(p.src));
  const refundOf = (row: BankRow) => {
    const shop = shopKey(row.desc);
    const isKnown = shops.some((s) => isSameShop(shop, s));
    const chance = refundChance(row, account?.type === 'credit', isKnown);
    return chance === 'maybe' && earned.some((s) => isSameShop(shop, s)) ? 'none' : chance;
  };
  const kindOf = (row: BankRow) => incomeKind(row, isOwed);
  const logged = findLogged(rows, loggedFor(from, records), (row, entry) =>
    isSameButAmount(row, kindOf(row), entry),
  );
  const past = newestFirst(records.exp);
  const guessSub = subcategoryGuesser();
  items = [];
  for (const row of rows) {
    const copy = logged.get(row);
    const refund = row.amount < 0 ? refundOf(row) : 'none';
    const isIncome = row.amount < 0 && refund === 'none';
    const income = isIncome ? readIncome(row, kindOf(row), account) : null;
    // for other money in too, in case it is made a refund
    const match = pastExpense(row.desc, past);
    const guess = match ? null : guessBankCategory(row.desc, row.kind);
    const found = match?.past.cat ?? guess?.category ?? 'wants';
    const likely = row.amount < 0 && !isSplitBucket(found) ? 'wants' : found;
    const sub = pastSubcategory(match?.past) || guessSub(row.desc, likely, row.kind, !guess?.isOwn);
    const cat = bucketFor(sub, likely);
    const pastTo =
      match?.past.to && match.past.to !== from && findAccount(match.past.to) ? match.past.to : '';
    const expense: Expense = {
      id: newId(),
      date: row.date,
      desc: income?.name ?? match?.name ?? tidyDescription(row.desc),
      amt: row.amount,
      cat,
      ...withSubcategory(isSplitBucket(cat) ? sub : ''),
      from,
      to: row.amount < 0 ? '' : pastTo || guessDestination(cat, row.desc, from),
    };
    const isMove = income?.income.as === 'move';
    const group = income
      ? isMove
        ? 'moved'
        : 'in'
      : row.amount < 0
        ? 'back'
        : match || guess
          ? 'sorted'
          : 'unsure';
    items.push({
      expense,
      income: income?.income ?? (row.amount < 0 ? { as: 'refund', source: '' } : null),
      shop: shopKey(row.desc),
      kind: row.kind,
      group: copy ? 'logged' : group,
      note: copy
        ? loggedNote(copy, row.amount)
        : (income?.note ?? (match ? 'like last time' : (guess?.reason ?? ''))),
      isChosen: !copy && refund !== 'maybe' && (income?.isSure ?? true),
      isByHand: false,
      isSubByHand: false,
    });
  }
  items.sort((a, b) => b.expense.date.localeCompare(a.expense.date));
}
/** Which entry a line is a copy of, and its amount if that is not the same. */
function loggedNote({ desc, date, amt }: Logged, amount: number) {
  const isEqual = Math.abs(amt - amount) < 0.005;
  return `${desc}, ${shortDate(date)}${isEqual ? '' : `, as ${money(Math.abs(amt))}`}`;
}

/** The year too, unless it is this one. */
const dateWithYear = (date: IsoDate) =>
  yearOf(date) === yearOf(clock.today) ? shortDate(date) : `${shortDate(date)}, ${yearOf(date)}`;
function itemHtml(item: Item, index: number) {
  const { expense, note, isChosen } = item;
  const name = esc(expense.desc);
  const controls = item.income && item.income.as !== 'refund' ? '' : bucketControls(expense, index);
  return `<div class="imr" data-i="${index}"><input type="checkbox" id="im-k${index}" data-im="on" aria-label="Import ${name}"${isChosen ? ' checked' : ''}><label for="im-k${index}"><b>${name}</b><small>${dateWithYear(expense.date)}${note ? ` · ${esc(note)}` : ''}</small></label><span class="num${expense.amt < 0 ? ' up' : ''}">${spentMoney(expense.amt)}</span><div class="ims">${item.income ? incomeControls(item.income, expense, index) : ''}${controls}</div></div>`;
}
const SAVED_AS: { key: SavedAs; name: string }[] = [
  { key: 'plan', name: 'Money in, to budget' },
  { key: 'kept', name: 'Money in, just saved' },
  { key: 'pay', name: 'Paycheck' },
  { key: 'move', name: 'Transfer' },
  { key: 'refund', name: 'Refund' },
];
function incomeControls({ as, source }: Income, { from }: Expense, index: number) {
  const options = SAVED_AS.map(({ key, name }) => optionHtml(key, name, key === as)).join('');
  const others = records.acct.filter((a) => a.id !== from && !isLiability(a));
  const sources =
    as === 'move'
      ? `<select id="im-o${index}" data-im="source" aria-label="Moved from"><option value="">Not tracked</option>${accountOptions(others, source)}</select>`
      : '';
  return `<select id="im-w${index}" data-im="as" aria-label="What it is">${options}</select>${sources}`;
}
/** Taking a refund off savings or a transfer would make them negative. */
const REFUNDABLE = CATEGORIES.filter((c) => isSplitBucket(c.key));
function bucketControls(expense: Expense, index: number) {
  const into = !isRefund(expense) && (bucketInfo(expense.cat)?.accountType || expense.cat === 'xfer');
  const others = records.acct.filter((a) => a.id !== expense.from);
  const destination = into
    ? `<select id="im-t${index}" data-im="to" aria-label="Moves into"><option value="">To: not tracked</option>${accountOptions(others, expense.to)}</select>`
    : '';
  const sub = isSplitBucket(expense.cat)
    ? `<select id="im-s${index}" data-im="sub" aria-label="Category">${subcategoryOptions(expense.cat, expense.sub)}</select>`
    : '';
  return `<select id="im-c${index}" data-im="cat" aria-label="Bucket">${categoryOptions(expense.cat, isRefund(expense) ? REFUNDABLE : CATEGORIES)}</select>${sub}${destination}`;
}
function draw() {
  $('#im-r').hidden = !file;
  if (!file) {
    $button('#im-go').disabled = true;
    $('#im-go').textContent = '';
    return;
  }
  setHtml(
    $('#im-l'),
    GROUPS.map(({ key, title, hint }) => {
      const rows = items.map((item, i) => (item.group === key ? itemHtml(item, i) : '')).join('');
      const count = items.filter((item) => item.group === key).length;
      return rows
        ? `<h3>${title} <small>${count}</small></h3>${hint ? `<p class="mute">${hint}</p>` : ''}${rows}`
        : '';
    }).join('') || '<p class="mute">Nothing was found in this file.</p>',
  );
  drawCheck();
  const { unreadable } = file;
  $('#im-o').textContent = unreadable ? `${unreadable} ${plural(unreadable, 'line')} could not be read.` : '';
  drawTotals();
}

const COMPARE = 'Compare these with your statement.';
/** What to look out for in a statement, or '' if everything about it is certain. */
function doubtsAbout(found: Statement) {
  const { difference, isCombined, isYearKnown, isWayKnown } = found;
  const doubts = [
    isSwapped && 'You swapped money in and out, so the check against the statement no longer applies.',
    !isYearKnown && 'The year was not clear, so look at the dates.',
    !isWayKnown && 'Money in and out may be the wrong way round. If so, swap them below.',
    isCombined && 'This statement seems to cover more than one account. Untick what belongs to another one.',
    !isCombined &&
      difference === null &&
      'The statement’s balances were not found, so nothing could be checked.',
    !!difference &&
      `These are off by ${money(difference)} from the statement’s balances. A line may be missing or misread.`,
  ].filter(Boolean);
  return doubts.length ? [...doubts, COMPARE].join(' ') : '';
}
function drawCheck() {
  const doubts = statement ? doubtsAbout(statement) : '';
  const line = $('#im-v');
  line.classList.toggle('bad', !!doubts);
  line.textContent = doubts || (statement ? 'Everything adds up to the balances on the statement.' : '');
}

const isNotSpending = ({ income }: Item) => !!income && income.as !== 'refund';
/** "expense", unless something chosen is not one. */
const nounFor = (chosen: Item[]) =>
  chosen.some(isNotSpending) ? (['entry', 'entries'] as const) : (['expense', 'expenses'] as const);
/** Refunds are taken off what was spent; other money in is said apart. */
function sumText(chosen: Item[]) {
  const sizeOf = (list: Item[]) => roundCents(sumBy(list, (item) => item.expense.amt));
  const [received, spent] = [chosen.filter(isNotSpending), chosen.filter((item) => !isNotSpending(item))];
  if (!received.length) {
    return money(sizeOf(spent));
  }
  const out = spent.length ? `${money(sizeOf(spent))} out, ` : '';
  return `${out}${money(-sizeOf(received))} in`;
}

const balanceNow = (account: Account) => roundCents(balanceOf(account));
/** What changes with every tick: the count, the balance question and the button. */
function drawTotals() {
  const chosen = chosenItems();
  const total = roundCents(sumBy(chosen, (item) => item.expense.amt));
  const button = $button('#im-go');
  button.disabled = !chosen.length;
  button.textContent = chosen.length ? `Import ${chosen.length} · ${sumText(chosen)}` : 'Nothing to import';

  const account = findAccount(accountId());
  $('#im-b').hidden = !account || !chosen.length;
  if (!account) {
    return;
  }
  const now = balanceNow(account);
  const after = isLiability(account) ? now + total : now - total;
  const hint = file?.balance
    ? ` The file ends at ${money(file.balance.amount)} on ${shortDate(file.balance.date)}.`
    : '';
  $('#im-bq').textContent =
    `${account.name} shows ${money(now)}. Does that already count these ${nounFor(chosen)[1]}?${hint}`;
  $('#im-by').textContent = `Yes, keep ${money(now)}`;
  $('#im-bn').textContent = `No, make it ${money(roundCents(after))}`;
  for (const answer of ['#im-by', '#im-bn']) {
    $(answer).setAttribute('aria-pressed', String(isCounted === (answer === '#im-by')));
  }
}

/** What is in the file, or what is wrong with it. */
async function transactionsIn(chosen: File): Promise<BankFile | Statement | string> {
  if (!(await isPdf(chosen))) {
    return (chosen.size <= MAX_BYTES && readBankFile(await chosen.text())) || NO_CSV;
  }
  if (chosen.size > MAX_PDF_BYTES) {
    return 'This PDF is too large. Use a CSV file instead.';
  }
  $('#im-fn').textContent = 'Reading…';
  const found = await readPdfStatement(chosen);
  return typeof found === 'string' ? PDF_PROBLEMS[found] : found;
}
async function readFile() {
  const chosen = $input('#im-f').files?.[0];
  reset();
  draw(); // the last file's list goes before the next one is read
  $('#im-fn').textContent = chosen?.name ?? 'No file chosen';
  if (!chosen) {
    return;
  }
  const found = await transactionsIn(chosen);
  if ($input('#im-f').files?.[0] !== chosen || !$dialog('#im').open) {
    return; // another file was chosen, or the app was locked, while this one was read
  }
  $('#im-fn').textContent = chosen.name;
  if (typeof found === 'string') {
    showError(found);
  } else if (found.rows.length > MAX_ROWS) {
    showError(
      `That is ${found.rows.length} transactions. Download a shorter period, up to ${MAX_ROWS} at a time.`,
    );
  } else {
    file = found;
    statement = 'difference' in found ? found : null;
    const name = chosen.name.toLowerCase();
    const named = records.acct.filter((a) => a.name && name.includes(a.name.toLowerCase()));
    if (named.length === 1) {
      $select('#im-a').value = named[0]!.id;
    }
    buildItems();
  }
  draw();
}
function reset() {
  stopReading();
  file = null;
  statement = null;
  items = [];
  isSwapped = false;
  isCounted = null;
  showError('');
}

function setSubcategory(expense: Expense, sub: string) {
  if (sub) {
    expense.sub = sub;
  } else {
    delete expense.sub;
  }
}

/** Another line of the same shop. Banks add words to a refund, so those may be named a little longer. */
const isShopOf = (item: Item, other: Item) =>
  !!item.shop && (other.shop === item.shop || (isRefund(other.expense) && isSameShop(item.shop, other.shop)));

function onChange(event: Event) {
  const control = event.target as HTMLInputElement | HTMLSelectElement;
  const item = items[Number(closest(event, '[data-i]')?.dataset.i ?? -1)];
  if (!item) {
    return;
  }
  if (control.dataset.im === 'on') {
    item.isChosen = (control as HTMLInputElement).checked;
    return drawTotals();
  }
  if (control.dataset.im === 'to') {
    item.expense.to = control.value;
    return;
  }
  if (item.income && control.dataset.im === 'source') {
    item.income.source = control.value;
    item.isChosen = true;
    draw();
    document.getElementById(control.id)?.focus();
    return;
  }
  if (item.income && control.dataset.im === 'as') {
    item.isByHand = true;
    const as = control.value as SavedAs;
    for (const other of items) {
      const follows = item.shop && other.shop === item.shop && !other.isByHand;
      if (other.income && (other === item || follows)) {
        other.income.as = as;
      }
    }
    draw();
    document.getElementById(control.id)?.focus();
    return;
  }
  if (control.dataset.im === 'sub') {
    item.isSubByHand = true;
    const { cat } = item.expense;
    for (const other of items) {
      const follows = isShopOf(item, other) && other.expense.cat === cat && !other.isSubByHand;
      if (other === item || follows) {
        setSubcategory(other.expense, control.value);
        other.expense.cat = bucketFor(control.value, cat);
      }
    }
    draw();
    document.getElementById(control.id)?.focus();
    return;
  }
  // the same shop goes to the same bucket, unless that one was already changed by hand
  const cat = control.value as Category;
  if (item.expense.cat === cat) {
    return;
  }
  item.isByHand = true;
  const guessSub = subcategoryGuesser();
  for (const other of items) {
    const canFollow = !other.isByHand && (isSplitBucket(cat) || !isRefund(other.expense));
    if (other === item || (isShopOf(item, other) && canFollow)) {
      const { sub = '' } = other.expense;
      const isAllowed = subcategoriesIn(cat).some((s) => s.name === sub);
      other.expense.cat = cat;
      setSubcategory(other.expense, isAllowed ? sub : guessSub(other.expense.desc, cat, other.kind));
      other.expense.to = isRefund(other.expense) ? '' : guessDestination(cat, other.shop, other.expense.from);
    }
  }
  draw();
  document.getElementById(control.id)?.focus();
}

/** What an entry adds to an account; below zero when it takes from it. */
const addsTo = (id: string, { collection, record }: NewEntry) =>
  collection === 'pay'
    ? amountPaidTo(record, id)
    : (record.to === id ? record.amt : 0) - (record.from === id ? record.amt : 0);

async function importChosen() {
  const picked = chosenItems();
  const chosen = picked.map((item) => entryFor(item.expense, item.income, records.acct));
  const [one, many] = nounFor(picked);
  const account = findAccount(accountId());
  if (account && isCounted === null) {
    showError(`Say whether ${account.name} already counts these ${many}.`);
    $('#im-by').focus();
    return;
  }
  // to keep a balance as it is, its opening balance takes the change
  const touched = records.acct.filter((a) => chosen.some((entry) => addsTo(a.id, entry) !== 0));
  const kept = account && isCounted ? touched : [];
  const adjusted = kept.map((a) => {
    const added = sumBy(chosen, (entry) => addsTo(a.id, entry));
    return { ...a, open: roundCents(a.open + (isLiability(a) ? added : -added)) };
  });
  await whileBusy($button('#im-go'), 'Saving…', () =>
    saveRecords([...chosen, ...adjusted.map((record) => ({ collection: 'acct' as const, record }))]),
  );
  if (!$dialog('#im').open) {
    return; // locked meanwhile
  }
  $dialog('#im').close();
  clock.month = chosen.reduce(
    (last, { record }) => (monthOf(record.date) > last ? monthOf(record.date) : last),
    '',
  );
  goTo('activity');
  toast(`Imported ${chosen.length} ${plural(chosen.length, one, many)}`, async () => {
    await saveRecords(kept.map((record) => ({ collection: 'acct' as const, record })));
    for (const collection of ['exp', 'pay'] as const) {
      const added = chosen.filter((entry) => entry.collection === collection);
      deleteRecords(
        collection,
        added.map(({ record }) => record.id),
      );
    }
  });
}

/** Forgets the file and everything shown from it. */
function clear() {
  reset();
  clearInputs('#im-f');
  setHtml($('#im-l'), '');
  for (const selector of ['#im-v', '#im-o', '#im-bq', '#im-by', '#im-bn', '#im-go']) {
    $(selector).textContent = '';
  }
  $('#im-fn').textContent = 'No file chosen';
  $('#im-r').hidden = true;
}
function open() {
  closeAddDialog();
  const none = '<option value="">Not tracked</option>';
  setHtml($('#im-a'), accountOptions(records.acct) + none);
  $select('#im-a').value = defaultAccountId();
  clear();
  $dialog('#im').showModal();
}

export function initImportBank() {
  const dialog = $dialog('#im');
  document.addEventListener('click', (event) => {
    if (closest(event, '[data-import]')) {
      open();
    }
  });
  const rebuild = () => {
    isCounted = null;
    showError('');
    buildItems();
    draw();
  };
  $('#im-f').addEventListener('change', readFile);
  $('#im-a').addEventListener('change', rebuild);
  $('#im-sw').addEventListener('click', () => {
    isSwapped = !isSwapped;
    rebuild();
  });
  $('#im-l').addEventListener('change', onChange);
  for (const [selector, answer] of [
    ['#im-by', true],
    ['#im-bn', false],
  ] as const) {
    $(selector).addEventListener('click', () => {
      isCounted = answer;
      pressOnly([$('#im-by'), $('#im-bn')], $(selector));
      showError('');
    });
  }
  $('#im-go').addEventListener('click', importChosen);
  $('#im-x').addEventListener('click', () => dialog.close());
  // this event can arrive after the window was opened again
  dialog.addEventListener('close', () => {
    if (!dialog.open) {
      clear();
    }
  });
  onLockScreen(clear);
}
