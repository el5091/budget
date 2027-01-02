/* Safe to spend, at the top of Overview: one number, and how it was worked out. */
import { shortDate } from '../lib/dates.ts';
import { $, $dialog, setHtml } from '../lib/dom.ts';
import { money, moneyWhole } from '../lib/format.ts';
import { safeToSpend } from '../model/safeToSpend.ts';
import { bigBills } from '../model/setAside.ts';
import type { SafeToSpend } from '../model/safeToSpend.ts';
import { isCurrentViewed, periodWord } from '../model/period.ts';
import { records } from '../state/records.ts';
import { openAddDialog } from './addDialog.ts';
import { onLockScreen } from './lockScreen.ts';

/** Whole dollars, rounded down: a cent too many is a cent too many. */
export const roundedDown = (n: number) => moneyWhole(Math.floor(n));

const untilText = ({ payday, until }: SafeToSpend) =>
  payday ? `until payday, ${shortDate(payday)}` : `until ${shortDate(until)}`;
export function noteOf(safe: SafeToSpend) {
  const { amount, days, money: at, plan } = safe;
  if (amount >= 1) {
    const daily = days > 1 && amount / days >= 1 ? `, about ${roundedDown(amount / days)} a day` : '';
    return `${untilText(safe)}${daily}`;
  }
  if (at.left < 0) {
    return `Bills and cards need ${money(-at.left)} more than you have ${untilText(safe)}`;
  }
  return plan && plan.left < 0
    ? `${money(-plan.left)} over your plan for Needs and Wants`
    : `Nothing to spare ${untilText(safe)}`;
}

const hasSetAside = () => bigBills().some((b) => b.isOn);

/** Pay that is on its way counts, but only the days until payday can be spent. */
const shareRows = ({ left, share }: NonNullable<SafeToSpend['plan']>): Row[] =>
  share && share.rest > left
    ? [[`Kept for after payday (${share.ofDays - share.days} of ${share.ofDays} days)`, left - share.rest]]
    : [];

type Row = [label: string, amount: number];
const rowsHtml = (rows: Row[], [label, total]: Row, isLower: boolean) =>
  `<dl${isLower ? ' class="low"' : ''}>${rows.map(([name, n]) => `<div><dt>${name}</dt><dd>${money(n)}</dd></div>`).join('')}<div class="tot"><dt>${label}</dt><dd>${money(total)}</dd></div></dl>`;

function explanationHtml(safe: SafeToSpend) {
  const { money: at, plan } = safe;
  const isMoneyLower = !plan || at.left <= plan.left;
  const optional = (rows: Row[]) => rows.filter(([, n]) => n !== 0);
  const accounts = rowsHtml(
    [
      ['Checking and cash', at.have],
      [safe.payday ? 'Bills before payday' : `Bills this ${periodWord()}`, -at.bills],
      ['Owed on credit cards', -at.cards],
      ...optional([
        ['Set aside for goals', -at.goals],
        ['Set aside for bills after payday', -at.aside],
        ['Kept for bills after payday', -at.later],
      ]),
    ],
    ['Left in your accounts', at.left],
    isMoneyLower,
  );
  const planned = plan
    ? rowsHtml(
        [
          [
            `Needs and Wants this ${periodWord()}${plan.share ? ', with pay still to come' : ''}`,
            plan.planned,
          ],
          [hasSetAside() ? 'Spent or set aside so far' : 'Spent so far', -plan.spent],
          ['Bills still to come', -plan.bills],
          ...shareRows(plan),
        ],
        ['Left in your plan', plan.left],
        !isMoneyLower,
      )
    : `<p class="mute">Your plan is not counted yet: it needs a paycheck this ${periodWord()}, or a split in dollars.</p>`;
  const lower = plan ? 'Safe to spend is the lower of these two. ' : '';
  return `<p class="mute">${lower}Savings and investments never count.</p>${accounts}${planned}`;
}
function hintOf({ payday, until }: SafeToSpend) {
  if (!payday) {
    return `No next paycheck is set to repeat, so this counts until ${shortDate(until)}.`;
  }
  return records.rec.some((r) => r.kind === 'exp' && r.active)
    ? ''
    : 'No repeating bills are set up. Add rent and the like, or this will be too high.';
}

export function drawSafeToSpend() {
  const safe = isCurrentViewed() ? safeToSpend() : null;
  $('#sts').hidden = !safe;
  $('.hero').classList.toggle('has-sts', !!safe);
  if (!safe) {
    if ($dialog('#sf').open) {
      $dialog('#sf').close();
    }
    clear();
    return;
  }
  $('#sts-a').textContent = roundedDown(safe.amount);
  $('#sts-n').textContent = noteOf(safe);
  setHtml($('#sf-l'), explanationHtml(safe));
  const hint = hintOf(safe);
  $('#sf-h').textContent = hint;
  $('#sf-add').hidden = !hint;
  $('#sf-add').textContent = safe.payday ? 'Add a bill' : 'Add your paycheck';
  $('#sf-add').dataset.tab = safe.payday ? 'exp' : 'pay';
}
function clear() {
  for (const selector of ['#sts-a', '#sts-n', '#sf-h']) {
    $(selector).textContent = '';
  }
  setHtml($('#sf-l'), ''); // not directly, or the same text would not be drawn again
}

export function initSafeToSpend() {
  $('#sts').addEventListener('click', () => $dialog('#sf').showModal());
  $('#sf-x').addEventListener('click', () => $dialog('#sf').close());
  $('#sf-add').addEventListener('click', () => {
    $dialog('#sf').close();
    if ($('#sf-add').dataset.tab === 'pay') {
      openAddDialog('pay', { withOptions: true }); // a payday is known once it repeats
    } else {
      openAddDialog('exp', { repeat: 'monthly' });
    }
  });
  onLockScreen(clear);
}
