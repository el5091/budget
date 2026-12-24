/* Asks how much a bill was when one that varies is due. */
import { countWaiting, entryIdFor, waitingFor } from '../app/repeating.ts';
import { addDays, shortDate } from '../lib/dates.ts';
import { $, $button, $input, $select, accountOptions, esc } from '../lib/dom.ts';
import { numberOf } from '../lib/forms.ts';
import { money } from '../lib/format.ts';
import { numberBox, settleAll } from '../lib/numberBox.ts';
import { roundCents } from '../lib/numbers.ts';
import { isRefund } from '../model/balances.ts';
import { isSameShop, shopKey } from '../model/bankMatch.ts';
import { expectedBill, lastLogged } from '../model/upcoming.ts';
import type { Expense, IsoDate, RepeatingExpense } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { deleteRecord, findRecord, isLoaded, records, saveRecords } from '../state/records.ts';
import { session } from '../state/session.ts';
import { onLockScreen } from './lockScreen.ts';
import { toast } from './toast.ts';

/** How far from its date a bill may have been logged by hand or from a bank file. */
const NEARBY_DAYS = 10;

/** What the card was drawn for, so redrawing the screen does not wipe what is being typed. */
let drawnFor = '';

function clear() {
  $('#blc').innerHTML = '';
  drawnFor = '';
}

/** The bill, if it was already logged by hand or came in from the bank. */
function alreadyLogged({ t }: RepeatingExpense, scheduled: IsoDate): Expense | undefined {
  const key = shopKey(t.desc);
  return records.exp.findLast(
    (e) =>
      !e.rec &&
      !isRefund(e) &&
      e.date >= addDays(scheduled, -NEARBY_DAYS) &&
      e.date <= addDays(scheduled, NEARBY_DAYS) &&
      (e.desc.toLowerCase() === t.desc.toLowerCase() || isSameShop(key, shopKey(e.desc))),
  );
}

export function drawBillCard() {
  const card = $('#blc');
  const [due] = session.key && isLoaded() ? waitingFor('exp') : [];
  card.hidden = !due;
  if (!due) {
    if (drawnFor) {
      clear();
    }
    return;
  }
  const { rule, scheduled } = due;
  const logged = alreadyLogged(rule, scheduled);
  const more = countWaiting('exp') - 1;
  const key = JSON.stringify([rule, scheduled, more, logged, records.acct.map((a) => [a.id, a.name])]);
  if (key === drawnFor) {
    return;
  }
  drawnFor = key;
  const [last] = lastLogged(rule, records.exp);
  const { amount } = expectedBill(rule, records.exp);
  const before = last ? ` Last time it was ${money(last.amt)}.` : '';
  const next = more > 0 ? ` ${more} more to enter after this.` : '';
  const found = logged
    ? `<p class="fnd">You logged ${esc(logged.desc)} for <b>${money(logged.amt)}</b> on ${shortDate(logged.date)}. <button type="button" class="sg" id="bl-use">That was this bill</button></p>`
    : '';
  card.innerHTML = `<h2>How much was ${esc(rule.t.desc)}?</h2>
    <p class="mute">Due ${shortDate(scheduled)}.${before}${next}</p>${found}
    <div class="pdf"><label>Amount${numberBox('bl-amt', { placeholder: amount ? `about ${amount}` : '0.00' })}</label><label>Date paid<input id="bl-date" type="date" value="${scheduled}"></label><label>Paid from<select id="bl-from"><option value="">Not tracked</option>${accountOptions(records.acct, rule.t.from)}</select></label></div>
    <p class="neg" id="bl-e" role="alert"></p>
    <div class="row"><button type="button" class="pri" id="bl-go">Add bill</button><button type="button" id="bl-skip">Skip this one</button></div>`;
  $('#bl-go').addEventListener('click', () => void add(rule, scheduled));
  $('#bl-skip').addEventListener('click', () => void answer(rule, scheduled, null, 'Skipped'));
  if (logged) {
    $('#bl-use').addEventListener('click', () => {
      const text = `${rule.t.desc} matched, nothing added twice`;
      void answer(rule, scheduled, { ...logged, rec: rule.id }, text);
    });
  }
}

async function add(rule: RepeatingExpense, scheduled: IsoDate) {
  const unreadable = settleAll($('#blc'));
  const amt = roundCents(numberOf('#bl-amt'));
  const date = $input('#bl-date').value;
  const problem =
    unreadable ||
    (amt > 0 ? '' : 'Enter how much it was.') ||
    (date && date <= clock.today ? '' : 'Pick the day it was paid.');
  if (problem) {
    $('#bl-e').textContent = problem;
    return;
  }
  $button('#bl-go').disabled = true;
  const id = entryIdFor(rule, scheduled); // the same on every device, so answering twice can't count twice
  const from = $select('#bl-from').value;
  await answer(
    rule,
    scheduled,
    { ...rule.t, id, date, amt, from, rec: rule.id },
    `${rule.t.desc} added · ${money(amt)}`,
  );
}

/** Marks the date as dealt with, along with the expense that settles it. */
async function answer(rule: RepeatingExpense, scheduled: IsoDate, expense: Expense | null, message: string) {
  const old = expense && findRecord('exp', expense.id);
  await saveRecords([
    ...(expense ? [{ collection: 'exp' as const, record: expense }] : []),
    { collection: 'rec', record: { ...rule, last: scheduled } },
  ]);
  toast(message, () => {
    if (expense && !old) {
      deleteRecord('exp', expense.id);
    }
    return saveRecords([
      ...(old ? [{ collection: 'exp' as const, record: old }] : []),
      { collection: 'rec', record: rule },
    ]);
  });
}

export function initBillCard() {
  onLockScreen(clear);
}
