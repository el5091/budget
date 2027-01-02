/* What each paycheck of the month is for, and plans kept by name to use again. */
import { calculate } from '../lib/arithmetic.ts';
import { shortDate } from '../lib/dates.ts';
import { $, $$, closest, esc, optionHtml, setHtml } from '../lib/dom.ts';
import { money } from '../lib/format.ts';
import { numberAttributes, withCents } from '../lib/numberBox.ts';
import { newId, roundCents } from '../lib/numbers.ts';
import type { MonthStats } from '../model/balances.ts';
import { isPlanned, nameOfPay } from '../model/moneyIn.ts';
import { BUCKETS, chip } from '../model/buckets.ts';
import {
  SAVED_PLAN_PREFIX,
  isSavedPlan,
  matchingPlan,
  monthPlan,
  planFor,
  planTotal,
  savedPlans,
  sharesOf,
  withPlan,
} from '../model/plans.ts';
import { periodOf, periodWord, within } from '../model/period.ts';
import type { MonthPlan } from '../model/plans.ts';
import { periodTargets } from '../model/targets.ts';
import type { Bucket, Paycheck, Plan, SavedPlan } from '../model/types.ts';
import { deleteRecord, findRecord, records, saveRecord } from '../state/records.ts';
import { toast } from './toast.ts';

const [USUAL, OWN] = ['', 'own'];

/* ---- Picking a plan, here and wherever a paycheck is entered ---- */

const savedOptions = () =>
  savedPlans()
    .map((s) => optionHtml(s.id, s.name))
    .join('');

/** Fills a plan list, keeping what was picked. Hides it when there is nothing saved to pick. */
export function fillPlanSelect(select: HTMLSelectElement, chosen = select.value) {
  setHtml(select, optionHtml(USUAL, 'How you split your pay') + savedOptions());
  select.value = savedPlans().some((s) => s.id === chosen) ? chosen : USUAL;
  select.closest('label')!.hidden = !savedPlans().length;
}
/** The picked plan in dollars, for a paycheck of this size; undefined for the usual one. */
export function pickedPlan(select: HTMLSelectElement, net: number): Plan | undefined {
  const saved = savedPlans().find((s) => s.id === select.value);
  return saved && planFor(saved, net);
}

/* ---- The month's paychecks ---- */

const boxHtml = (bucket: Bucket, name: string, color: string) =>
  `<label>${chip(color, name)}<input ${numberAttributes()} data-ppb="${bucket}" aria-label="${name}"></label>`;

function cardHtml(paycheck: Paycheck) {
  const boxes = BUCKETS.map(({ key, name, color }) => boxHtml(key, name, color)).join('');
  return `<div class="pp" data-pp="${esc(paycheck.id)}">
    <div class="pph"><p><b>${esc(nameOfPay(paycheck))}</b><small>${shortDate(paycheck.date)}</small></p><span class="num">${money(paycheck.net)}</span></div>
    <label class="ppl">Plan<select data-pps>${optionHtml(USUAL, 'How you split your pay')}${savedOptions()}${optionHtml(OWN, 'Its own amounts')}</select></label>
    <div class="ppb">${boxes}</div>
    <div class="ppf"><span data-ppn></span><button type="button" class="sg" data-ppk>Save as a plan</button></div>
    <form class="ppk" hidden autocomplete="off"><label>Name this plan<input maxlength="40" placeholder="Rent check"></label><button class="pri">Save plan</button></form>
  </div>`;
}
/** Fills in a card without rebuilding it, so moving from box to box keeps its place. */
function fillCard(card: HTMLElement, paycheck: Paycheck, plan: Plan) {
  const { net } = paycheck;
  for (const input of card.querySelectorAll<HTMLInputElement>('[data-ppb]')) {
    if (input !== document.activeElement) {
      input.value = withCents(String(plan[input.dataset.ppb as Bucket]));
    }
  }
  const saved = matchingPlan(paycheck.plan, net, savedPlans());
  card.querySelector<HTMLSelectElement>('[data-pps]')!.value = paycheck.plan ? (saved?.id ?? OWN) : USUAL;
  card.querySelector<HTMLElement>('[data-ppk]')!.hidden = !!saved || !(net > 0);
  const left = roundCents(net - planTotal(plan));
  const note = card.querySelector('[data-ppn]')!;
  note.className = left < 0 ? 'neg' : 'mute';
  note.textContent =
    left === 0
      ? 'All of it planned'
      : left > 0
        ? `${money(left)} not planned yet`
        : `${money(-left)} more than this check`;
}

const describeShares = (plan: Plan) =>
  BUCKETS.filter((b) => plan[b.key] > 0)
    .map((b) => `${b.name} ${Math.round(plan[b.key])}%`)
    .join(' · ') || 'Nothing planned';
const savedHtml = (plan: SavedPlan) =>
  `<div class="svp"><p><b>${esc(plan.name)}</b><small>${describeShares(plan)}</small></p><button type="button" class="x" data-spd="${esc(plan.id)}" aria-label="Delete ${esc(plan.name)}">×</button></div>`;

const byDate = (paychecks: Paycheck[]) => [...paychecks].sort((a, b) => a.date.localeCompare(b.date));

export function drawPaycheckPlans(stats: MonthStats, { plans }: MonthPlan) {
  const ordered = byDate(stats.paychecks);
  setHtml(
    $('#pl-c'),
    ordered.map(cardHtml).join('') ||
      `<p class="mute">Log a paycheck this ${periodWord()} to give it its own plan.</p>`,
  );
  $$('#pl-c .pp').forEach((card, i) => {
    const paycheck = ordered[i]!;
    fillCard(card, paycheck, plans[stats.paychecks.indexOf(paycheck)]!);
  });
  $('#pl-sw').hidden = !savedPlans().length;
  setHtml($('#pl-s'), savedPlans().map(savedHtml).join(''));
}

/* ---- Changes. Each saves at once and can be undone. ---- */

/** The paycheck of the card an event came from, and what it plans now. */
function cardOf(event: Event) {
  const card = closest(event, '.pp');
  const paycheck = card && findRecord('pay', card.dataset.pp!);
  if (!card || !paycheck) {
    return null;
  }
  const isInside = within(periodOf(paycheck.date));
  const together = records.pay.filter((p) => isPlanned(p) && isInside(p.date));
  const plan = monthPlan(together, periodTargets()).plans[together.indexOf(paycheck)]!;
  return { card, paycheck, plan };
}
function setPlan(paycheck: Paycheck, plan: Plan | undefined, message: string) {
  void saveRecord('pay', withPlan(paycheck, plan));
  toast(message, () => saveRecord('pay', paycheck));
}

function onChange(event: Event) {
  const found = cardOf(event);
  if (!found) {
    return;
  }
  const { paycheck, plan } = found;
  const select = closest<HTMLSelectElement>(event, '[data-pps]');
  if (select) {
    const saved = savedPlans().find((s) => s.id === select.value);
    const chosen = saved ? planFor(saved, paycheck.net) : select.value === OWN ? plan : undefined;
    setPlan(paycheck, chosen, saved ? `${saved.name} applied` : 'Plan saved');
    return;
  }
  const input = closest<HTMLInputElement>(event, '[data-ppb]');
  if (!input) {
    return;
  }
  const bucket = input.dataset.ppb as Bucket;
  const typed = calculate(input.value);
  if (typed === null) {
    input.value = String(plan[bucket]); // emptied by accident: 0 has to be typed
    return;
  }
  const amount = roundCents(Math.max(0, typed));
  input.value = String(amount);
  if (amount !== plan[bucket]) {
    setPlan(paycheck, { ...plan, [bucket]: amount }, 'Plan saved');
  }
}

function saveByName(event: Event) {
  event.preventDefault();
  const found = cardOf(event);
  const input = found?.card.querySelector<HTMLInputElement>('.ppk input');
  const name = input?.value.trim();
  if (!found || !input || !name) {
    input?.focus();
    return;
  }
  const { card, paycheck, plan } = found;
  card.querySelector<HTMLFormElement>('.ppk')!.hidden = true;
  input.value = '';
  // the same name again replaces the old one
  const old = savedPlans().find((s) => s.name.toLowerCase() === name.toLowerCase());
  const saved: SavedPlan = {
    id: old?.id ?? SAVED_PLAN_PREFIX + newId(),
    name,
    ...sharesOf(plan, paycheck.net),
  };
  void saveRecord('cfg', saved);
  toast(`${name} ${old ? 'updated' : 'saved. Pick it on any paycheck'}`, () =>
    old ? saveRecord('cfg', old) : deleteRecord('cfg', saved.id),
  );
}

export function initPaycheckPlans() {
  const cards = $('#pl-c');
  cards.addEventListener('change', onChange);
  cards.addEventListener('submit', saveByName);
  cards.addEventListener('click', (event) => {
    if (closest(event, '[data-ppk]')) {
      const form = closest(event, '.pp')!.querySelector<HTMLFormElement>('.ppk')!;
      form.hidden = !form.hidden;
      form.querySelector('input')!.focus();
    }
  });
  $('#pl-s').addEventListener('click', (event) => {
    const old = deletePlan(closest(event, '[data-spd]')?.dataset.spd);
    if (old) {
      toast(`${old.name} deleted. Paychecks using it keep their amounts`, () => saveRecord('cfg', old));
    }
  });
}
function deletePlan(id: string | undefined) {
  const old = id ? deleteRecord('cfg', id) : undefined;
  return old && isSavedPlan(old) ? old : undefined;
}
