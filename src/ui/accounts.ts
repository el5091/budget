import { monthName } from '../lib/dates.ts';
import { $, accountOptions, esc, setHtml } from '../lib/dom.ts';
import { money, moneyWhole } from '../lib/format.ts';
import { sumBy, wholePercents } from '../lib/numbers.ts';
import {
  ACCOUNT_TYPES,
  accountRank,
  accountSwatch,
  accountType,
  isLiability,
  planName,
} from '../model/accountTypes.ts';
import { accountFlow, balanceOf, netWorth } from '../model/balances.ts';
import { sharesValue } from '../model/holdings.ts';
import type { Account } from '../model/types.ts';
import { isByPay, isCurrentViewed, viewedPeriod, within } from '../model/period.ts';
import { clock } from '../state/clock.ts';
import { accountLabel } from './icons.ts';
import { viewedName } from './period.ts';
import { records } from '../state/records.ts';

type AccountWithBalance = Account & { balance: number };

/** What cards and loans owe you, because more was paid than was due. */
const overpaidIn = (accounts: AccountWithBalance[]) =>
  sumBy(accounts, (a) => (isLiability(a) ? Math.max(-a.balance, 0) : 0));
/** "Owed", or that it was paid too much; then the amount goes without its minus. */
export const debtLabel = (balance: number) => (balance < 0 ? 'Overpaid' : 'Owed');

export function drawAccounts() {
  const accounts = records.acct
    .map((a) => ({ ...a, balance: balanceOf(a) }))
    .sort((a, b) => accountRank(a.type) - accountRank(b.type) || a.name.localeCompare(b.name));
  $('#k-nw').textContent = moneyWhole(netWorth());
  const assets = sumBy(accounts, (a) => (isLiability(a) ? 0 : a.balance));
  const debts = accounts.filter(isLiability);
  const owed = sumBy(debts, (a) => Math.max(a.balance, 0));
  const overpaid = overpaidIn(debts);
  $('#k-nwp').textContent =
    owed || overpaid
      ? `${moneyWhole(assets)} you have${overpaid ? `, plus ${moneyWhole(overpaid)} you overpaid` : ''}${owed ? `, minus ${moneyWhole(owed)} you owe` : ''}`
      : '';
  drawBars(accounts);
  setHtml(
    $('#cards'),
    accounts.map(cardHtml).join('') ||
      '<p class="mute">No accounts yet. Add checking, savings, investment, credit card and loan accounts with the Add account button.</p>',
  );
}

/** What you have and what you owe: two bars on one scale, so their lengths can be compared. */
function drawBars(accounts: AccountWithBalance[]) {
  const have = accounts.filter((a) => !isLiability(a) && a.balance > 0);
  const owe = accounts.filter((a) => isLiability(a) && a.balance > 0);
  const totalHave = sumBy(have, (a) => a.balance);
  const totalOwe = sumBy(owe, (a) => a.balance);
  const longest = Math.max(totalHave, totalOwe) || 1;
  const bar = (list: AccountWithBalance[], style: (a: Account) => string) =>
    list
      .map(
        (a) =>
          `<div data-tip="${esc(a.name)} · ${moneyWhole(a.balance)}" style="width:${(a.balance / longest) * 100}%;${style(a)}"></div>`,
      )
      .join('');
  $('#alloc').innerHTML = bar(have, (a) => `background:${accountType(a.type).color}`);
  $('#debt').innerHTML = bar(owe, () => '');
  $('#debt').hidden = $('#owe').hidden = !owe.length;
  const overpaid = overpaidIn(accounts);
  $('#have').innerHTML =
    have.length || overpaid
      ? `What you have <b>${moneyWhole(totalHave)}</b>${overpaid ? `, plus <b>${moneyWhole(overpaid)}</b> you overpaid` : ''}`
      : '';
  $('#owe').innerHTML = owe.length ? `What you owe <b>${moneyWhole(totalOwe)}</b>` : '';

  const totals = ACCOUNT_TYPES.map((type) => ({
    type,
    total: sumBy(have, (a) => (accountType(a.type) === type ? a.balance : 0)),
  })).filter((t) => t.total > 0);
  const percents = wholePercents(totals.map((t) => t.total));
  $('#alab').innerHTML = totals
    .map(
      ({ type, total }, i) =>
        `<span class="chip">${accountSwatch(type.key)}${type.name} ${moneyWhole(total)} · ${percents[i]}%</span>`,
    )
    .join('');
}

/** What moved in the budget on screen. Money that helps is green: coming in, or paying off a debt. */
export function monthHtml(account: Account) {
  const { in: received, out, back } = accountFlow(account.id, within(viewedPeriod()));
  const owed = isLiability(account);
  const moves = [
    !owed && received > 0 && `<b class="up">+${moneyWhole(received)} in</b>`,
    owed && received > back && `<b class="up">−${moneyWhole(received - back)} paid</b>`,
    owed && back > 0 && `<b class="up">−${moneyWhole(back)} refunded</b>`,
    out > 0 && `<b>${owed ? '+' : '−'}${moneyWhole(out)} ${owed ? 'charged' : 'out'}</b>`,
  ].filter(Boolean);
  return `<div class="cm"><span>${isByPay() || isCurrentViewed() ? viewedName() : monthName(clock.viewed)}</span><span>${moves.join('') || 'No change'}</span></div>`;
}
function cardHtml(account: AccountWithBalance) {
  const { id, type, balance } = account;
  const owed = isLiability(account);
  const isBad = owed ? balance > 0 : balance < 0;
  const shares = sharesValue(id);
  return `<div class="card">
    <div class="row"><span class="chip">${accountSwatch(type)}${planName(account) || accountType(type).name}</span><button data-ed="acct:${esc(id)}">Edit</button></div>
    <b>${accountLabel(account)}</b>${owed ? `<span class="mute sm">${debtLabel(balance)}</span>` : ''}
    <p class="num${isBad ? ' neg' : ''}">${money(owed ? Math.abs(balance) : balance)}</p>
    ${shares > 0 ? `<p class="mute sm">Shares ${moneyWhole(shares)} · Cash ${moneyWhole(balance - shares)}</p>` : ''}
    ${monthHtml(account)}
  </div>`;
}

const chosenByHand = new WeakSet<HTMLSelectElement>();
/** From now on this select keeps what the person picked. */
export const keepChoice = (select: HTMLSelectElement) => chosenByHand.add(select);

/** What each select was last set to by us, to tell a suggestion from a choice. */
const lastSuggested = new WeakMap<HTMLSelectElement, string>();

/** Lists accounts in a select. A choice stays if it is still there; a suggestion follows the newest one. */
export function fillAccountSelect(
  select: HTMLSelectElement,
  accounts: Account[],
  { empty, suggested = '' }: { empty: string; suggested?: string },
) {
  const before = select.value;
  setHtml(select, `<option value="">${empty}</option>${accountOptions(accounts)}`);
  const isByHand = chosenByHand.has(select);
  const isSuggestion = !isByHand && before === lastSuggested.get(select);
  const isKept = before && !isSuggestion && accounts.some((a) => a.id === before);
  const wanted = isKept ? before : isByHand ? '' : suggested;
  lastSuggested.set(select, suggested);
  if (select.value !== wanted) {
    select.value = wanted;
  }
}
