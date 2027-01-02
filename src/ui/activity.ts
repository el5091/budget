/* Activity: this month's expenses, paychecks and other money in. */
import { shortDate, yearOf } from '../lib/dates.ts';
import { $, $$, $input, esc, pressOnly, setHtml } from '../lib/dom.ts';
import { money, moneyWhole, plural, spentMoney } from '../lib/format.ts';
import { sumBy } from '../lib/numbers.ts';
import { allExpenses, isRefund, viewedExpenses } from '../model/balances.ts';
import type { MonthStats } from '../model/balances.ts';
import { BUCKETS, categoryChip } from '../model/buckets.ts';
import { isExtra, isPlanned, nameOfPay } from '../model/moneyIn.ts';
import { newestFirst } from '../model/order.ts';
import { subcategoryName } from '../model/subcategories.ts';
import type { Expense, Paycheck } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { paidAccountIds } from '../model/paychecks.ts';
import { periodWord } from '../model/period.ts';
import { othersShare, ownShare } from '../model/sharedCosts.ts';
import { records } from '../state/records.ts';
import { accountLabelOf, categoryLabel, iconHtml } from './icons.ts';
import { onLockScreen } from './lockScreen.ts';
import { showPart } from './parts.ts';
import { goTo } from './router.ts';
import { dateCell, deleteCell, emptyRow, refTo } from './entryRow.ts';

const MAX_REMEMBERED = 60;
/** Search results are shown this many at a time. */
const RESULTS = 100;
const CHOICES = [{ key: 'all', name: 'All' }, ...BUCKETS, { key: 'xfer', name: 'Transfers' }];
let resultsShown = RESULTS;
let filter = 'all';
/** Only this category; '' for expenses without one, null for all. */
let subFilter: string | null = null;

function expenseRow(expense: Expense, showsYear: boolean) {
  const ref = refTo('exp', expense);
  const sub = subcategoryName(expense);
  const isShared = othersShare(expense) > 0;
  const accounts = [accountLabelOf(expense.from), expense.to ? `→ ${accountLabelOf(expense.to)}` : ''];
  return `<tr data-ed="${ref}">${dateCell(expense, showsYear)}<td class="a"><b>${esc(expense.desc)}</b>${isRefund(expense) ? ' <span class="sbn">Refund</span>' : ''}${isShared ? `<small class="mute shr">Your share ${money(ownShare(expense))}</small>` : ''}</td><td class="m">${categoryChip(expense.cat)}${sub ? ` <span class="sbn">${categoryLabel(sub)}</span>` : ''}</td><td class="m mute">${accounts.filter(Boolean).join(' ')}</td><td class="r b"><b${isRefund(expense) ? ' class="up"' : ''}>${spentMoney(expense.amt)}</b></td>${deleteCell(ref)}</tr>`;
}
/** Every word has to be in the description, category, account or amount. */
function matcher(search: string) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const names = new Map(records.acct.map((a) => [a.id, a.name]));
  return (e: Expense) => {
    const amount = money(Math.abs(e.amt));
    const about = [e.desc, subcategoryName(e), names.get(e.from), names.get(e.to), amount].join(' ');
    const text = `${about} ${amount.replaceAll(',', '')}`.toLowerCase();
    return words.every((word) => text.includes(word));
  };
}
export function drawExpenses() {
  const search = $input('#xq').value.trim();
  const isMatch = matcher(search);
  const found = (search ? allExpenses() : viewedExpenses()).filter(
    (e) =>
      (filter === 'all' || e.cat === filter) &&
      (subFilter === null || subcategoryName(e) === subFilter) &&
      isMatch(e),
  );
  const shown = search ? found.slice(0, resultsShown) : found;
  const isFiltered = filter !== 'all' || subFilter !== null;
  const nothing = search
    ? `Nothing matches${filter === 'all' ? '' : ` in ${filterName()}`}, in any month.`
    : `No expenses${isFiltered ? ' match' : ''} this ${periodWord()}.`;
  $('#x-more').hidden = shown.length === found.length;
  $('#x-more').textContent = `Show more (${found.length - shown.length} left)`;
  $('#x-sub').hidden = subFilter === null;
  $('#x-sub').textContent = `${subFilter || 'No category'} ×`;
  setHtml($('#xt'), shown.map((e) => expenseRow(e, !!search)).join('') || emptyRow(6, nothing));
  const total = money(sumBy(found, ownShare));
  const what = search ? 'found' : plural(found.length, 'entry', 'entries');
  $('#x-tot').textContent = found.length ? `${found.length} ${what} · ${total} ·` : '';
  const names = [...new Set(records.exp.map((e) => e.desc))].slice(-MAX_REMEMBERED);
  $('#e-hist').innerHTML = names.map((name) => `<option value="${esc(name)}">`).join('');
}

const paidInto = (entry: Paycheck) => paidAccountIds(entry).map(accountLabelOf).filter(Boolean).join(' + ');
const taxRate = (tax: number, gross: number) => `${((tax / gross) * 100).toFixed(1)}%`;
function paycheckRow(paycheck: Paycheck) {
  const ref = refTo('pay', paycheck);
  const accounts = paidInto(paycheck);
  const { gross, tax, ded, net } = paycheck;
  const deductions = ded ? `<small class="mute"> + ${money(ded)} taken out</small>` : '';
  const onPhone = (label: string) => `<span class="mo">${label} </span>`;
  return `<tr data-ed="${ref}">${dateCell(paycheck)}<td class="a"><b>${esc(paycheck.src || 'Paycheck')}</b></td><td class="r m">${onPhone('Before taxes')}${money(gross)}</td><td class="r m">${onPhone('Taxes')}${money(tax)}${deductions}</td><td class="r b"><b class="up">+${money(net)}</b></td><td class="r m">${gross ? taxRate(tax, gross) : '—'}</td><td class="m mute">${accounts ? onPhone('→') : ''}${accounts}</td>${deleteCell(ref)}</tr>`;
}
function extraRow(entry: Paycheck) {
  const ref = refTo('pay', entry);
  const outside = isPlanned(entry) ? '' : ' <span class="sbn">Not in plan</span>';
  return `<tr data-ed="${ref}">${dateCell(entry)}<td class="a"><b>${esc(nameOfPay(entry))}</b>${outside}</td><td class="m mute">${paidInto(entry)}</td><td class="r b"><b class="up">+${money(entry.net)}</b></td>${deleteCell(ref)}</tr>`;
}
export function drawPaychecks(stats: MonthStats) {
  const sorted = newestFirst(stats.paychecks.filter((p) => !isExtra(p)));
  setHtml(
    $('#pt'),
    sorted.map(paycheckRow).join('') || emptyRow(8, `No paychecks logged this ${periodWord()}.`),
  );

  const year = yearOf(clock.viewed);
  const inYear = records.pay.filter((p) => yearOf(p.date) === year);
  const thisYear = inYear.filter((p) => !isExtra(p));
  const gross = sumBy(thisYear, (p) => p.gross);
  const tax = sumBy(thisYear, (p) => p.tax);
  const ded = sumBy(thisYear, (p) => p.ded ?? 0);
  const net = sumBy(thisYear, (p) => p.net);
  $('#p-ytd').textContent = thisYear.length
    ? `${year} so far: ${moneyWhole(gross)} before taxes · ${moneyWhole(tax)} taxes (${gross ? taxRate(tax, gross) : '0%'}) · ${ded ? `${moneyWhole(ded)} taken out · ` : ''}${moneyWhole(net)} take-home ·`
    : '';

  setHtml(
    $('#it'),
    newestFirst(stats.extras).map(extraRow).join('') ||
      emptyRow(5, `No other money in this ${periodWord()}.`),
  );
  const extras = inYear.filter(isExtra);
  $('#i-ytd').textContent = extras.length ? `${year} so far: ${money(sumBy(extras, (p) => p.net))} ·` : '';
}

const filterName = () => CHOICES.find((c) => c.key === filter)?.name;
const filterButtons = () => $$('#xf button[data-f]');
function setFilter(bucket: string, sub: string | null) {
  filter = bucket;
  subFilter = sub;
  const buttons = filterButtons();
  pressOnly(
    buttons,
    buttons.find((b) => b.dataset.f === bucket)!,
  );
  drawExpenses();
}
/** Opens the month's expenses in one category; '' for those without, null for the whole bucket. */
export function showExpenses(bucket: string, sub: string | null) {
  $input('#xq').value = '';
  setFilter(bucket, sub);
  goTo('activity');
  showPart('expenses');
}

export function initActivity() {
  $('#x-sub').insertAdjacentHTML(
    'beforebegin',
    CHOICES.map(
      ({ key, name }) => `<button aria-pressed="${key === filter}" data-f="${key}">${name}</button>`,
    ).join(''),
  );
  for (const button of filterButtons()) {
    button.addEventListener('click', () => {
      setFilter(button.dataset.f!, null);
    });
  }
  $('#x-sub').addEventListener('click', () => setFilter(filter, null));
  $('#xq').addEventListener('input', () => {
    resultsShown = RESULTS;
    drawExpenses();
  });
  $('#x-more').addEventListener('click', () => {
    resultsShown += RESULTS;
    drawExpenses();
  });
  onLockScreen(() => {
    $input('#xq').value = '';
    subFilter = null;
    $('#x-sub').textContent = '';
  });
}

export interface RecentEntry {
  id: string;
  ref: string;
  date: string;
  name: string;
  kind: string;
  /** Of its category. */
  icon?: string;
  amount: string;
}
export const recentRow = ({ ref, date, name, kind, icon, amount }: RecentEntry) =>
  `<div class="rc" data-ed="${ref}"><span><b>${esc(name)}</b><small>${shortDate(date)} · ${iconHtml(icon)}${esc(kind)}</small></span><span class="num${amount.startsWith('+') ? ' up' : ''}">${amount}</span></div>`;
