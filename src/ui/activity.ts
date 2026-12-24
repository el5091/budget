/* Activity: this month's expenses and paychecks. */
import { shortDate, yearOf } from '../lib/dates.ts';
import { $, $$, $input, esc, pressOnly, setHtml } from '../lib/dom.ts';
import { money, moneyWhole, spentMoney } from '../lib/format.ts';
import { sumBy } from '../lib/numbers.ts';
import { accountName, isRefund, paycheckAccountNames, viewedMonthExpenses } from '../model/balances.ts';
import type { MonthStats } from '../model/balances.ts';
import { BUCKETS, categoryChip } from '../model/buckets.ts';
import { subcategoryName } from '../model/subcategories.ts';
import type { Expense, Paycheck } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { onLockScreen } from './lockScreen.ts';
import { goTo } from './router.ts';
import { dateCell, deleteCell, emptyRow, refTo } from './entryRow.ts';

const MAX_REMEMBERED = 60;
let filter = 'all';
/** Only this category; '' for expenses without one, null for all. */
let subFilter: string | null = null;

function expenseRow(expense: Expense) {
  const ref = refTo('exp', expense);
  const sub = subcategoryName(expense);
  const accounts = [accountName(expense.from), expense.to ? `→ ${accountName(expense.to)}` : ''];
  return `<tr data-ed="${ref}">${dateCell(expense)}<td class="a"><b>${esc(expense.desc)}</b>${isRefund(expense) ? ' <span class="sbn">Refund</span>' : ''}</td><td class="m">${categoryChip(expense.cat)}${sub ? ` <span class="sbn">${esc(sub)}</span>` : ''}</td><td class="m mute">${esc(accounts.filter(Boolean).join(' '))}</td><td class="r b"><b${isRefund(expense) ? ' class="up"' : ''}>${spentMoney(expense.amt)}</b></td>${deleteCell(ref)}</tr>`;
}
export function drawExpenses() {
  const search = $input('#xq').value.trim().toLowerCase();
  const shown = viewedMonthExpenses().filter(
    (e) =>
      (filter === 'all' || e.cat === filter) &&
      (subFilter === null || subcategoryName(e) === subFilter) &&
      (e.desc.toLowerCase().includes(search) || subcategoryName(e).toLowerCase().includes(search)),
  );
  const isFiltered = filter !== 'all' || search || subFilter !== null;
  $('#x-sub').hidden = subFilter === null;
  $('#x-sub').textContent = `${subFilter || 'No category'} ×`;
  setHtml(
    $('#xt'),
    shown.map(expenseRow).join('') || emptyRow(6, `No expenses${isFiltered ? ' match' : ''} this month.`),
  );
  $('#x-tot').textContent = shown.length
    ? `${shown.length} entries · ${money(sumBy(shown, (e) => e.amt))} ·`
    : '';
  const names = [...new Set(records.exp.map((e) => e.desc))].slice(-MAX_REMEMBERED);
  $('#e-hist').innerHTML = names.map((name) => `<option value="${esc(name)}">`).join('');
}

const taxRate = (tax: number, gross: number) => `${((tax / gross) * 100).toFixed(1)}%`;
function paycheckRow(paycheck: Paycheck) {
  const ref = refTo('pay', paycheck);
  const accounts = paycheckAccountNames(paycheck);
  const { gross, tax, ded, net } = paycheck;
  const deductions = ded ? `<small class="mute"> + ${money(ded)} deductions</small>` : '';
  const onPhone = (label: string) => `<span class="mo">${label} </span>`;
  return `<tr data-ed="${ref}">${dateCell(paycheck)}<td class="a"><b>${esc(paycheck.src || 'Paycheck')}</b></td><td class="r m">${onPhone('Gross')}${money(gross)}</td><td class="r m">${onPhone('Taxes')}${money(tax)}${deductions}</td><td class="r b"><b>${money(net)}</b></td><td class="r m">${gross ? taxRate(tax, gross) : '—'}</td><td class="m mute">${accounts ? onPhone('→') : ''}${esc(accounts)}</td>${deleteCell(ref)}</tr>`;
}
export function drawPaychecks(stats: MonthStats) {
  const sorted = [...stats.paychecks].sort((a, b) => b.date.localeCompare(a.date));
  setHtml($('#pt'), sorted.map(paycheckRow).join('') || emptyRow(8, 'No paychecks logged this month.'));

  const year = yearOf(clock.month);
  const thisYear = records.pay.filter((p) => yearOf(p.date) === year);
  const gross = sumBy(thisYear, (p) => p.gross);
  const tax = sumBy(thisYear, (p) => p.tax);
  const ded = sumBy(thisYear, (p) => p.ded ?? 0);
  const net = sumBy(thisYear, (p) => p.net);
  $('#p-ytd').textContent = thisYear.length
    ? `${year} so far: ${moneyWhole(gross)} gross · ${moneyWhole(tax)} taxes (${gross ? taxRate(tax, gross) : '0%'}) · ${ded ? `${moneyWhole(ded)} deductions · ` : ''}${moneyWhole(net)} take-home ·`
    : '';
}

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
/** Opens the month's expenses in one category; '' for those without. */
export function showExpenses(bucket: string, sub: string) {
  $input('#xq').value = '';
  setFilter(bucket, sub);
  goTo('activity');
  $('#av [data-s=expenses]').click();
}

export function initActivity() {
  const choices = [{ key: 'all', name: 'All' }, ...BUCKETS, { key: 'xfer', name: 'Transfers' }];
  $input('#xq').insertAdjacentHTML(
    'beforebegin',
    choices
      .map(({ key, name }) => `<button aria-pressed="${key === filter}" data-f="${key}">${name}</button>`)
      .join(''),
  );
  for (const button of filterButtons()) {
    button.addEventListener('click', () => {
      setFilter(button.dataset.f!, null);
    });
  }
  $('#x-sub').addEventListener('click', () => setFilter(filter, null));
  $('#xq').addEventListener('input', drawExpenses);
  onLockScreen(() => {
    subFilter = null;
    $('#x-sub').textContent = '';
  });
}

export interface RecentEntry {
  ref: string;
  date: string;
  name: string;
  kind: string;
  amount: string;
}
export const recentRow = ({ ref, date, name, kind, amount }: RecentEntry) =>
  `<div class="rc" data-ed="${ref}"><span><b>${esc(name)}</b><small>${shortDate(date)} · ${esc(kind)}</small></span><span class="num">${amount}</span></div>`;
