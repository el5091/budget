/* Importing a bank's CSV file or PDF statement: choose the file, look over what was found, save. The file is read on this
   device and never sent anywhere. */
import { isPdf, readPdfStatement, stopReading } from '../app/pdfFile.ts';
import type { PdfProblem } from '../app/pdfFile.ts';
import { guessBankCategory, subcategoryGuesser } from '../app/sortWords.ts';
import { monthOf, shortDate, yearOf } from '../lib/dates.ts';
import {
  $,
  $button,
  $dialog,
  $input,
  $select,
  accountOptions,
  closest,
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
import type { BankFile } from '../model/bankFile.ts';
import {
  findLogged,
  isSameShop,
  pastExpense,
  refundChance,
  shopKey,
  tidyDescription,
} from '../model/bankMatch.ts';
import { bucketInfo, categoryOptions } from '../model/buckets.ts';
import type { Statement } from '../model/statement.ts';
import { subcategoriesOf, subcategoryName, withSubcategory } from '../model/subcategories.ts';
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

type Group = 'unsure' | 'sorted' | 'back' | 'logged';
const GROUPS: { key: Group; title: string; hint?: string }[] = [
  { key: 'unsure', title: 'Check these', hint: 'Not sure where these go, so they start as Wants.' },
  { key: 'sorted', title: 'Sorted for you' },
  {
    key: 'back',
    title: 'Money back',
    hint: 'A refund lowers what you spent. Tick only real refunds, not card payments or pay.',
  },
  { key: 'logged', title: 'Already logged' },
];
interface Item {
  expense: Expense;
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
  const text = ` ${shopKey(desc)} `;
  const named = others.filter((a) =>
    shopKey(a.name)
      .split(' ')
      .some((word) => word.length > 3 && text.includes(` ${word} `)),
  );
  const cards = liabilityAccounts().filter((a) => a.type === 'credit' && a.id !== from);
  const likely = named.length ? named : /\b(card|crd)\b/i.test(desc) ? cards : [];
  return likely.length === 1 ? likely[0]!.id : '';
}

/** What you filed the same shop under, unless you removed that category since. */
function pastSubcategory(past: Expense | undefined) {
  const name = past ? subcategoryName(past) : '';
  return subcategoriesOf(past?.cat ?? '').some((s) => s.name === name) ? name : '';
}

function buildItems() {
  if (!file) {
    return;
  }
  const from = accountId();
  const account = findAccount(from);
  const isOutPositive = isSpendingPositive(file, !!account && isLiability(account)) !== isSwapped;
  const all = file.rows.map((row) => ({ ...row, amount: isOutPositive ? row.amount : -row.amount }));
  const spent = all.filter((row) => row.amount > 0);
  const paid = records.exp.filter((e) => !isRefund(e) && e.cat !== 'xfer').map((e) => e.desc);
  const shops = [...new Set([...spent.map((row) => row.desc), ...paid].map(shopKey))];
  const refunds = new Map(
    all
      .filter((row) => row.amount < 0)
      .map((row) => {
        const shop = shopKey(row.desc);
        return [
          row,
          refundChance(
            row,
            account?.type === 'credit',
            shops.some((s) => isSameShop(shop, s)),
          ),
        ] as const;
      })
      .filter(([, chance]) => chance !== 'none'),
  );
  const rows = [...spent, ...refunds.keys()];
  const logged = findLogged(rows, records.exp, from);
  const newestFirst = [...records.exp].sort((a, b) => b.date.localeCompare(a.date));
  const guessSub = subcategoryGuesser();
  items = rows
    .map((row): Item => {
      const match = pastExpense(row.desc, newestFirst);
      const guess = match ? null : guessBankCategory(row.desc, row.kind);
      const copy = logged.get(row);
      const refund = refunds.get(row);
      const found = match?.past.cat ?? guess?.category ?? 'wants';
      const cat = refund && found === 'xfer' ? 'wants' : found;
      const pastTo =
        match?.past.to && match.past.to !== from && findAccount(match.past.to) ? match.past.to : '';
      const expense: Expense = {
        id: newId(),
        date: row.date,
        desc: match?.name ?? tidyDescription(row.desc),
        amt: row.amount,
        cat,
        ...withSubcategory(pastSubcategory(match?.past) || guessSub(row.desc, cat, row.kind)),
        from,
        to: refund ? '' : pastTo || guessDestination(cat, row.desc, from),
      };
      return {
        expense,
        shop: shopKey(row.desc),
        kind: row.kind,
        group: copy ? 'logged' : refund ? 'back' : match || guess ? 'sorted' : 'unsure',
        note: copy
          ? `${copy.desc}, ${shortDate(copy.date)}`
          : match
            ? 'like last time'
            : (guess?.reason ?? ''),
        isChosen: !copy && refund !== 'maybe',
        isByHand: false,
        isSubByHand: false,
      };
    })
    .sort((a, b) => b.expense.date.localeCompare(a.expense.date));
}

/** The year too, unless it is this one. */
const dateWithYear = (date: IsoDate) =>
  yearOf(date) === yearOf(clock.today) ? shortDate(date) : `${shortDate(date)}, ${yearOf(date)}`;
function itemHtml(item: Item, index: number) {
  const { expense, note, isChosen } = item;
  const name = esc(expense.desc);
  const into = !isRefund(expense) && (bucketInfo(expense.cat)?.accountType || expense.cat === 'xfer');
  const others = records.acct.filter((a) => a.id !== expense.from);
  const destination = into
    ? `<select id="im-t${index}" data-im="to" aria-label="Moves into"><option value="">To: not tracked</option>${accountOptions(others, expense.to)}</select>`
    : '';
  const sub = subcategoriesOf(expense.cat).length
    ? `<select id="im-s${index}" data-im="sub" aria-label="Category">${subcategoryOptions(expense.cat, expense.sub)}</select>`
    : '';
  return `<div class="imr" data-i="${index}"><input type="checkbox" id="im-k${index}" data-im="on" aria-label="Import ${name}"${isChosen ? ' checked' : ''}><label for="im-k${index}"><b>${name}</b><small>${dateWithYear(expense.date)}${note ? ` · ${esc(note)}` : ''}</small></label><span class="num${isRefund(expense) ? ' up' : ''}">${spentMoney(expense.amt)}</span><div class="ims"><select id="im-c${index}" data-im="cat" aria-label="Bucket">${categoryOptions(expense.cat)}</select>${sub}${destination}</div></div>`;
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
    }).join('') || '<p class="mute">No spending was found in this file.</p>',
  );
  drawCheck();
  const received = file.rows.length - items.length;
  const leftOut = [
    received &&
      `${received} ${plural(received, 'deposit or payment', 'deposits or payments')} received left out. Log paychecks and other money in with + Add.`,
    file.unreadable && `${file.unreadable} ${plural(file.unreadable, 'line')} could not be read.`,
  ];
  $('#im-o').textContent = leftOut.filter(Boolean).join(' ');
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

const balanceNow = (account: Account) => roundCents(balanceOf(account));
/** What changes with every tick: the count, the balance question and the button. */
function drawTotals() {
  const chosen = chosenItems();
  const total = roundCents(sumBy(chosen, (item) => item.expense.amt));
  const button = $button('#im-go');
  button.disabled = !chosen.length;
  button.textContent = chosen.length ? `Import ${chosen.length} · ${money(total)}` : 'Nothing to import';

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
    `${account.name} shows ${money(now)}. Does that already count these expenses?${hint}`;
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
  if (control.dataset.im === 'sub') {
    item.isSubByHand = true;
    for (const other of items) {
      const isAlike = item.shop && other.shop === item.shop && other.expense.cat === item.expense.cat;
      if (other === item || (isAlike && !other.isSubByHand)) {
        setSubcategory(other.expense, control.value);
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
    if (other === item || (item.shop && other.shop === item.shop && !other.isByHand)) {
      other.expense.cat = cat;
      setSubcategory(other.expense, guessSub(other.expense.desc, cat, other.kind));
      other.expense.to = isRefund(other.expense) ? '' : guessDestination(cat, other.shop, other.expense.from);
    }
  }
  draw();
  document.getElementById(control.id)?.focus();
}

async function importChosen() {
  const chosen = chosenItems().map((item) => item.expense);
  const account = findAccount(accountId());
  if (account && isCounted === null) {
    showError(`Say whether ${account.name} already counts these expenses.`);
    $('#im-by').focus();
    return;
  }
  // to keep a balance as it is, its opening balance takes the change
  const touched = records.acct.filter((a) => chosen.some((e) => e.from === a.id || e.to === a.id));
  const kept = account && isCounted ? touched : [];
  const adjusted = kept.map((a) => {
    const out = sumBy(chosen, (e) => (e.from === a.id ? e.amt : 0) - (e.to === a.id ? e.amt : 0));
    return { ...a, open: roundCents(a.open + (isLiability(a) ? -out : out)) };
  });
  await whileBusy($button('#im-go'), 'Saving…', () =>
    saveRecords([
      ...chosen.map((record) => ({ collection: 'exp' as const, record })),
      ...adjusted.map((record) => ({ collection: 'acct' as const, record })),
    ]),
  );
  if (!$dialog('#im').open) {
    return; // locked meanwhile
  }
  $dialog('#im').close();
  clock.month = chosen.reduce((last, e) => (monthOf(e.date) > last ? monthOf(e.date) : last), '');
  goTo('activity');
  toast(`Imported ${chosen.length} ${plural(chosen.length, 'expense')}`, async () => {
    await saveRecords(kept.map((record) => ({ collection: 'acct' as const, record })));
    deleteRecords(
      'exp',
      chosen.map((e) => e.id),
    );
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
