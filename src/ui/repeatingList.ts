import { shortDate } from '../lib/dates.ts';
import { $, esc, setHtml } from '../lib/dom.ts';
import { money } from '../lib/format.ts';
import { paidAccountIds } from '../model/paychecks.ts';
import { categoryInfo } from '../model/buckets.ts';
import { isExtra, nameOfPay } from '../model/moneyIn.ts';
import { FREQUENCIES, lastHandled, nextDate, paydayFor } from '../model/schedule.ts';
import type { Repeating } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { findRecord, records, saveRecord } from '../state/records.ts';
import { refTo } from './entryRow.ts';
import { accountLabelOf } from './icons.ts';
import { toast } from './toast.ts';

function describe(rule: Repeating) {
  if (rule.kind === 'pay') {
    return {
      name: nameOfPay(rule.t),
      amount: rule.vary ? 'Varies' : `+${money(rule.t.net)}`,
      kind: isExtra(rule.t) ? 'money in' : 'paycheck',
      from: '',
      to: paidAccountIds(rule.t).map(accountLabelOf).filter(Boolean).join(' + '),
    };
  }
  const { desc, amt, cat, from, to } = rule.t;
  return {
    name: desc,
    amount: rule.vary ? 'Varies' : money(amt),
    kind: categoryInfo(cat).name,
    from: accountLabelOf(from),
    to: accountLabelOf(to),
  };
}
function whenText(rule: Repeating) {
  const scheduled = nextDate(rule);
  if (!rule.active) {
    return 'paused';
  }
  if (!scheduled) {
    return '';
  }
  const arrives = paydayFor(rule, scheduled);
  const isWaiting = rule.vary && arrives <= clock.today;
  return isWaiting ? 'waiting on Overview' : `next ${shortDate(arrives)}`;
}
function rowHtml(rule: Repeating) {
  const { name, amount, kind, from, to } = describe(rule);
  const details = [FREQUENCIES[rule.freq].name, whenText(rule), kind];
  if (from) {
    details.push(`from ${from}`);
  }
  if (to) {
    details.push(`to ${to}`);
  }
  if (rule.kind === 'exp' && rule.share?.length) {
    details.push(`split with ${rule.share.map((p) => esc(p.who)).join(', ')}`);
  }
  return `<div class="rrow${rule.active ? '' : ' off'}" data-ed="${refTo('rec', rule)}"><b>${esc(name)}</b><span class="num${rule.kind === 'pay' && !rule.vary ? ' up' : ''}">${amount}</span><button data-tog="${esc(rule.id)}">${rule.active ? 'Pause' : 'Resume'}</button><span class="m mute">${details.join(' · ')}</span></div>`;
}

export function drawRepeating() {
  const sorted = [...records.rec].sort((a, b) => (nextDate(a) ?? '').localeCompare(nextDate(b) ?? ''));
  setHtml(
    $('#recl'),
    sorted.map(rowHtml).join('') ||
      '<p class="mute">Nothing repeats yet. When you add an expense, paycheck or other money in, choose how often under More options.</p>',
  );
}

export function togglePaused(id: string) {
  const rule = findRecord('rec', id);
  if (!rule) {
    return;
  }
  const active = !rule.active;
  const changed: Repeating = { ...rule, active };
  if (active && lastHandled(rule) < clock.today) {
    changed.last = clock.today; // what was missed while paused stays unlogged
  }
  void saveRecord('rec', changed);
  toast(
    active
      ? `Resumed — next ${shortDate(nextDate(changed)) || 'soon'}`
      : 'Paused — nothing will be logged until you resume',
  );
}
