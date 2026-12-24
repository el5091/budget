/* Asks how much came in when a paycheck that varies is due. */
import { countWaiting, waitingFor } from '../app/repeating.ts';
import { shortDate } from '../lib/dates.ts';
import { $, $button, $input, $select, esc, pauseButtons } from '../lib/dom.ts';
import { numberOf } from '../lib/forms.ts';
import { money } from '../lib/format.ts';
import { numberBox, settleAll } from '../lib/numberBox.ts';
import { roundCents } from '../lib/numbers.ts';
import { assetAccounts } from '../model/balances.ts';
import { splitAmounts, withSplit } from '../model/paychecks.ts';
import { matchingPlan, savedPlans } from '../model/plans.ts';
import { entryIdFor, isWeekend, paydayFor } from '../model/schedule.ts';
import type { IsoDate, RepeatingPaycheck } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { deleteRecord, isLoaded, saveRecord } from '../state/records.ts';
import { session } from '../state/session.ts';
import { onLockScreen } from './lockScreen.ts';
import { fillPlanSelect, pickedPlan } from './paycheckPlans.ts';
import { SplitEditor } from './splitEditor.ts';
import { toast } from './toast.ts';

const split = new SplitEditor('pd');
/** What the card was drawn for, so redrawing the screen does not wipe what is being typed. */
let drawnFor = '';

function clear() {
  $('#pdc').innerHTML = '';
  drawnFor = '';
}

export function drawPaydayCard() {
  const card = $('#pdc');
  const [due] = session.key && isLoaded() ? waitingFor('pay') : [];
  card.hidden = !due;
  if (!due) {
    if (drawnFor) {
      clear();
    }
    return;
  }
  const { rule, scheduled } = due;
  const accounts = assetAccounts();
  const key = [rule.id, scheduled, ...[...accounts, ...savedPlans()].map((a) => a.id + a.name)].join('|');
  if (key === drawnFor) {
    return;
  }
  const isNext = !!drawnFor;
  drawnFor = key;
  const arrived = paydayFor(rule, scheduled);
  const more = countWaiting('pay') - 1;
  const moved =
    arrived === scheduled
      ? ''
      : `, paid ${shortDate(arrived)} because ${shortDate(scheduled)} is a ${isWeekend(scheduled) ? 'weekend' : 'bank holiday'}`;
  const amountInput = (id: string, placeholder: string) => numberBox(id, { placeholder });
  card.innerHTML = `<h2>Payday. How much came in?</h2>
    <p class="mute">${esc(rule.t.src || 'Paycheck')} for ${shortDate(scheduled)}${moved}.${more > 0 ? ` ${more} more to enter after this.` : ''}</p>
    <div class="pdf"><label>Take-home${amountInput('pd-net', rule.t.net ? `about ${rule.t.net}` : '0.00')}</label><label>Before taxes (optional)${amountInput('pd-gross', '0.00')}</label><label>Date it arrived<input id="pd-date" type="date" value="${arrived}"></label><label>Plan<select id="pd-plan"></select></label>${split.html(rule.t.to)}</div>
    <p class="neg" id="pd-e" role="alert"></p>
    <div class="row"><button type="button" class="pri" id="pd-go">Add paycheck</button><button type="button" id="pd-skip">Skip this one</button></div>`;
  if (isNext) {
    pauseButtons(card);
  }
  split.load(rule.t.split);
  fillPlanSelect($select('#pd-plan'), matchingPlan(rule.t.plan, rule.t.net, savedPlans())?.id);
  $('#pd-go').addEventListener('click', () => void add(rule, scheduled));
  $('#pd-skip').addEventListener('click', () => void skip(rule, scheduled));
}

function problemWith(net: number, gross: number, date: IsoDate) {
  if (!(net > 0)) {
    return 'Enter how much came in.';
  }
  if (gross && gross < net) {
    return 'Before taxes should be more than take-home.';
  }
  if (!date || date > clock.today) {
    return 'Pick the day it arrived.';
  }
  return split.problem(net);
}

async function add(rule: RepeatingPaycheck, scheduled: IsoDate) {
  const unreadable = settleAll($('#pdc'));
  const net = roundCents(numberOf('#pd-net'));
  const gross = roundCents(numberOf('#pd-gross'));
  const date = $input('#pd-date').value;
  const problem = unreadable || problemWith(net, gross, date);
  if (problem) {
    $('#pd-e').textContent = problem;
    return;
  }
  $button('#pd-go').disabled = true;
  const plan = pickedPlan($select('#pd-plan'), net);
  const id = entryIdFor(rule, scheduled); // the same on every device, so answering twice can't count twice
  await saveRecord('pay', {
    id,
    date,
    src: rule.t.src,
    gross: gross || net,
    tax: gross ? roundCents(gross - net) : 0,
    net,
    to: $select('#pd-to').value,
    ...withSplit(splitAmounts(split.read(), net)),
    ...(plan ? { plan } : {}),
    rec: rule.id,
  });
  await saveRecord('rec', { ...rule, last: scheduled });
  toast(`Paycheck added · ${money(net)} take-home`, () => {
    deleteRecord('pay', id);
    return saveRecord('rec', rule);
  });
}
async function skip(rule: RepeatingPaycheck, scheduled: IsoDate) {
  await saveRecord('rec', { ...rule, last: scheduled });
  toast('Skipped', () => saveRecord('rec', rule));
}

export function initPaydayCard() {
  onLockScreen(clear);
}
