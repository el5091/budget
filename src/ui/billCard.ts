/* Asks how much a bill was when one that varies is due. */
import { countWaiting, waitingFor } from '../app/repeating.ts';
import { shortDate } from '../lib/dates.ts';
import { $, $button, $input, $select, accountOptions, esc, pauseButtons } from '../lib/dom.ts';
import { numberOf } from '../lib/forms.ts';
import { money } from '../lib/format.ts';
import { numberBox, settleAll } from '../lib/numberBox.ts';
import { roundCents } from '../lib/numbers.ts';
import { entryIdFor } from '../model/schedule.ts';
import { iousOfBill, partsOf, shareProblem } from '../model/sharedCosts.ts';
import { alreadyLogged, expectedBill, lastLogged } from '../model/upcoming.ts';
import type { Expense, IsoDate, RepeatingExpense } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { deleteRecord, deleteRecords, isLoaded, records, saveRecords } from '../state/records.ts';
import { session } from '../state/session.ts';
import { onLockScreen } from './lockScreen.ts';
import { toast } from './toast.ts';

/** What the card was drawn for, so redrawing the screen does not wipe what is being typed. */
let drawnFor = '';

function clear() {
  $('#blc').innerHTML = '';
  drawnFor = '';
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
  const logged = alreadyLogged(rule, scheduled, records.exp);
  const more = countWaiting('exp') - 1;
  const key = JSON.stringify([rule, scheduled, more, logged, records.acct.map((a) => [a.id, a.name])]);
  if (key === drawnFor) {
    return;
  }
  const isNext = !!drawnFor;
  drawnFor = key;
  const [last] = lastLogged(rule, records.exp);
  const { amount } = expectedBill(rule, records.exp);
  const before = last ? ` Last time it was ${money(last.amt)}.` : '';
  const split = rule.share?.length ? ` Split with ${esc(rule.share.map((p) => p.who).join(', '))}.` : '';
  const next = more > 0 ? ` ${more} more to enter after this.` : '';
  const found = logged
    ? `<p class="fnd">You logged ${esc(logged.desc)} for <b>${money(logged.amt)}</b> on ${shortDate(logged.date)}. <button type="button" class="sg" id="bl-use">That was this bill</button></p>`
    : '';
  card.innerHTML = `<h2 tabindex="-1">How much was ${esc(rule.t.desc)}?</h2>
    <p class="mute">Due ${shortDate(scheduled)}.${before}${split}${next}</p>${found}
    <div class="pdf"><label>Amount${numberBox('bl-amt', { placeholder: amount ? `about ${amount}` : '0.00' })}</label><label>Date paid<input id="bl-date" type="date" value="${scheduled}"></label><label>Paid from<select id="bl-from"><option value="">Not tracked</option>${accountOptions(records.acct, rule.t.from)}</select></label></div>
    <p class="neg" id="bl-e" role="alert"></p>
    <div class="row"><button type="button" class="pri" id="bl-go">Add bill</button><button type="button" id="bl-skip">Skip this one</button></div>`;
  if (isNext) {
    pauseButtons(card);
  }
  $('#bl-go').addEventListener('click', () => void add(rule, scheduled));
  $('#bl-amt').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      void add(rule, scheduled);
    }
  });
  $('#bl-skip').addEventListener('click', () => void answer(rule, scheduled, null, 'Skipped'));
  if (logged) {
    $('#bl-use').addEventListener('click', () => {
      const text = `${rule.t.desc} matched, nothing added twice`;
      const bill = { ...logged, id: entryIdFor(rule, scheduled), rec: rule.id };
      void answer(rule, scheduled, { bill, replaced: logged }, text);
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
    (rule.share?.length ? shareProblem(amt, rule.share) : '') ||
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
    { bill: { ...rule.t, id, date, amt, from, rec: rule.id } },
    `${rule.t.desc} added · ${money(amt)}`,
  );
}

/** Marks the date as dealt with, along with the expense that settles it. One already logged is saved again under
    the bill's own id, so an answer from another device replaces it instead of adding a second. */
async function answer(
  rule: RepeatingExpense,
  scheduled: IsoDate,
  settled: { bill: Expense; replaced?: Expense } | null,
  message: string,
) {
  const { bill, replaced } = settled ?? {};
  // one already split by hand keeps the IOUs it has
  const old = replaced ? partsOf(replaced.id) : [];
  const ious = !bill ? [] : old.length ? old.map((o) => ({ ...o, exp: bill.id })) : iousOfBill(rule, bill);
  const isTyping = $('#blc').contains(document.activeElement);
  const saved = saveRecords([
    ...(bill ? [{ collection: 'exp' as const, record: bill }] : []),
    ...ious.map((record) => ({ collection: 'owed' as const, record })),
    { collection: 'rec', record: { ...rule, last: scheduled } },
  ]);
  if (replaced) {
    deleteRecord('exp', replaced.id);
  }
  await saved;
  if (isTyping) {
    const next = $('#blc').hidden ? $('#sts') : $('#blc h2');
    (next.getClientRects().length ? next : $('#de-go')).focus();
  }
  toast(message, () => {
    if (bill) {
      deleteRecord('exp', bill.id);
    }
    if (!old.length) {
      deleteRecords(
        'owed',
        ious.map((o) => o.id),
      );
    }
    return saveRecords([
      ...(replaced ? [{ collection: 'exp' as const, record: replaced }] : []),
      ...old.map((record) => ({ collection: 'owed' as const, record })),
      { collection: 'rec', record: rule },
    ]);
  });
}

export function initBillCard() {
  onLockScreen(clear);
}
