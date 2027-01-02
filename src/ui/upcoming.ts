/* Coming up, on Overview: the bills on the way, and whether each account can cover them. */
import { shortDate } from '../lib/dates.ts';
import { $, $$, $dialog, esc, pressOnly, setHtml } from '../lib/dom.ts';
import { money, plural } from '../lib/format.ts';
import { assetAccounts, balanceToday } from '../model/balances.ts';
import { categoryInfo } from '../model/buckets.ts';
import type { Account } from '../model/types.ts';
import { comingUp, outlookFor, totalBills } from '../model/upcoming.ts';
import type { BillTotal, Coming, Outlook } from '../model/upcoming.ts';
import { isCurrentViewed } from '../model/period.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { refTo } from './entryRow.ts';
import { accountLabel, accountLabelOf } from './icons.ts';

const range = { days: 14 };

/** "$120.00 in all", or what can be said when amounts vary. */
export function totalText({ count, amount, isGuess, unknown }: BillTotal) {
  if (unknown === count) {
    return `${plural(count, 'its amount is', 'their amounts are')} not known yet`;
  }
  const rest = unknown ? `, plus ${unknown} whose amount is not known yet` : '';
  return `${isGuess ? 'about ' : ''}${money(amount)} in all${rest}`;
}
function summaryOf(coming: Coming[]) {
  const bills = totalBills(coming);
  return bills.count
    ? `${bills.count} ${plural(bills.count, 'bill')} in the next ${range.days} days, ${totalText(bills)}.`
    : `No bills in the next ${range.days} days.`;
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
  return `<div class="ua${outlook.shortOn ? ' short' : ''}"><p><b>${accountLabel(account)}</b><span class="num">${money(balance)}</span></p><p>${verdictOf(outlook)}</p></div>`;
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
      .map(accountLabelOf)
      .filter(Boolean)
      .join(' + ');
  const [from, to] = [names(false), names(true)];
  const unknown = 'amount not known, so not counted';
  if (item.kind === 'pay') {
    return [to && `to ${to}`, item.amount == null && unknown];
  }
  if (item.amount == null) {
    return [categoryInfo(item.kind).name, unknown];
  }
  return [
    categoryInfo(item.kind).name,
    from ? `from ${from}` : 'no account chosen, so not checked',
    to && `to ${to}`,
  ];
}
function rowHtml(item: Coming) {
  const when = item.due ? `${shortDate(item.due)}, waiting for the amount` : shortDate(item.date);
  const details = [when, ...detailsOf(item)].filter(Boolean).join(' · ');
  return `<div class="rc" data-ed="${refTo(item.ref.collection, item.ref)}"><span><b>${esc(item.name)}</b><small>${details}</small></span><span class="num${item.kind === 'pay' ? ' in' : ''}">${amountOf(item)}</span></div>`;
}

const hasRepeatingExpense = () => records.rec.some((r) => r.kind === 'exp' && r.active);

export function drawUpcoming() {
  // It is about the days after today, so it would only confuse next to another month.
  const isShown = isCurrentViewed() && records.acct.length > 0;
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

/** Scrolls to it, or opens it in a window while its card is hidden. */
export function showUpcoming() {
  const upcoming = $('#up');
  if (upcoming.getClientRects().length) {
    upcoming.scrollIntoView({ block: 'start' });
    return;
  }
  const home = upcoming.parentElement!;
  $('#uw-b').append(upcoming);
  $('#uw').addEventListener('close', () => home.append(upcoming), { once: true });
  $dialog('#uw').showModal();
}

export function initUpcoming() {
  $('#uw-x').addEventListener('click', () => $dialog('#uw').close());
  const buttons = $$('#up-r button');
  for (const button of buttons) {
    button.addEventListener('click', () => {
      range.days = Number(button.dataset.days);
      pressOnly(buttons, button);
      drawUpcoming();
    });
  }
}
