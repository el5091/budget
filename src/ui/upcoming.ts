/* Coming up, on Overview: the bills on the way, and whether each account can cover them. */
import { shortDate } from '../lib/dates.ts';
import { $, $$, esc, pressOnly, setHtml } from '../lib/dom.ts';
import { money, plural } from '../lib/format.ts';
import { sumBy } from '../lib/numbers.ts';
import { accountFlow, accountName, assetAccounts, balanceOf } from '../model/balances.ts';
import { categoryInfo } from '../model/buckets.ts';
import type { Account } from '../model/types.ts';
import { comingUp, outlookFor } from '../model/upcoming.ts';
import type { Coming, Outlook } from '../model/upcoming.ts';
import { clock, isThisMonth } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { refTo } from './entryRow.ts';

const range = { days: 14 };

/** The balance without entries dated ahead, which are listed as coming instead. */
function balanceToday(account: Account) {
  const ahead = accountFlow(account.id, (date) => !!date && date > clock.today);
  return balanceOf(account) - (ahead.in - ahead.out);
}

const isBill = (item: Coming) => item.kind === 'needs' || item.kind === 'wants';
function summaryOf(coming: Coming[]) {
  const bills = coming.filter(isBill);
  if (!bills.length) {
    return `No bills in the next ${range.days} days.`;
  }
  const total = money(sumBy(bills, (b) => b.amount ?? 0));
  return `${bills.length} ${plural(bills.length, 'bill')} in the next ${range.days} days, ${total} in all.`;
}

function verdictOf({ lowest, lowestOn, shortOn, needsPay }: Outlook) {
  if (shortOn) {
    const until = lowestOn === shortOn ? '' : ` to get through ${shortDate(lowestOn)}`;
    return `Runs short on ${shortDate(shortOn)}. Needs ${money(-lowest)} more${until}.`;
  }
  const enough = needsPay ? 'Enough if your paycheck comes in as expected' : 'Enough';
  return `${enough}. Lowest is ${money(lowest)} on ${shortDate(lowestOn)}.`;
}
function accountHtml(account: Account, coming: Coming[]) {
  const balance = balanceToday(account);
  const outlook = outlookFor(coming, account.id, balance);
  if (!outlook) {
    return '';
  }
  return `<div class="ua${outlook.shortOn ? ' short' : ''}"><p><b>${esc(account.name)}</b><span class="num">${money(balance)}</span></p><p>${verdictOf(outlook)}</p></div>`;
}

function amountOf({ kind, amount, estimated }: Coming) {
  if (amount == null) {
    return 'Varies';
  }
  return estimated ? `about ${money(amount)}` : `${kind === 'pay' ? '+' : ''}${money(amount)}`;
}
function detailsOf(item: Coming) {
  const names = (isIn: boolean) =>
    Object.keys(item.moves)
      .filter((id) => item.moves[id]! >= 0 === isIn)
      .map(accountName)
      .filter(Boolean)
      .join(' + ');
  const [from, to] = [names(false), names(true)];
  if (item.kind === 'pay') {
    return [to && `to ${to}`, item.amount == null && 'amount not known, so not counted'];
  }
  return [
    categoryInfo(item.kind).name,
    from ? `from ${from}` : 'no account chosen, so not checked',
    to && `to ${to}`,
  ];
}
function rowHtml(item: Coming) {
  const details = [shortDate(item.date), ...detailsOf(item)].filter(Boolean).join(' · ');
  return `<div class="rc" data-ed="${refTo(item.ref.collection, item.ref)}"><span><b>${esc(item.name)}</b><small>${esc(details)}</small></span><span class="num${item.kind === 'pay' ? ' in' : ''}">${amountOf(item)}</span></div>`;
}

const hasRepeatingExpense = () => records.rec.some((r) => r.kind === 'exp' && r.active);

export function drawUpcoming() {
  // It is about the days after today, so it would only confuse next to another month.
  const isShown = isThisMonth() && records.acct.length > 0;
  $('#up').hidden = !isShown;
  const coming = isShown ? comingUp(records, clock.today, range.days) : [];
  $('#up-s').textContent =
    coming.length || hasRepeatingExpense()
      ? summaryOf(coming)
      : 'Add rent, phone, subscriptions and card payments once. You will see here whether each account can cover them.';
  const accounts = assetAccounts().map((account) => accountHtml(account, coming));
  setHtml($('#up-a'), accounts.join(''));
  setHtml($('#up-l'), coming.map(rowHtml).join(''));
}

export function initUpcoming() {
  const buttons = $$('#up-r button');
  for (const button of buttons) {
    button.addEventListener('click', () => {
      range.days = Number(button.dataset.days);
      pressOnly(buttons, button);
      drawUpcoming();
    });
  }
}
