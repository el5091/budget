/* Plan: which big bills to set part of each paycheck aside for. */
import { shortDate } from '../lib/dates.ts';
import { $, closest, esc, setHtml } from '../lib/dom.ts';
import { money } from '../lib/format.ts';
import { bigBills } from '../model/setAside.ts';
import type { BigBill } from '../model/setAside.ts';
import { findRecord, saveRecord } from '../state/records.ts';
import { toast } from './toast.ts';

function noteOf({ isOn, amount, parts, held, due, rule }: BigBill) {
  const when = `${amount ? `${rule.vary ? 'about ' : ''}${money(amount)} due ` : 'Due '}${shortDate(due)}`;
  if (!amount) {
    return `${when}. How much is not known yet.`;
  }
  if (!isOn) {
    return `${when}, counted all at once.`;
  }
  const each = parts > 1 ? `in ${parts} parts of about ${money(amount / parts)}` : 'from one paycheck';
  return `${when}, ${each}. ${money(held)} set aside so far.`;
}
const rowHtml = (bill: BigBill) =>
  `<div class="sas"><p><b>${esc(bill.rule.t.desc)}</b><small>${noteOf(bill)}</small></p><button type="button" data-sas="${esc(bill.rule.id)}" aria-pressed="${bill.isOn}" aria-label="Set aside for ${esc(bill.rule.t.desc)}">${bill.isOn ? 'Setting aside' : 'Set aside'}</button></div>`;

export function drawSetAside() {
  const bills = bigBills();
  $('#sa').hidden = !bills.length;
  setHtml($('#sa-l'), bills.map(rowHtml).join(''));
}

export function initSetAside() {
  $('#sa-l').addEventListener('click', (event) => {
    const button = closest(event, '[data-sas]');
    const rule = button && findRecord('rec', button.dataset.sas!);
    if (rule?.kind !== 'exp') {
      return;
    }
    const spread = !rule.spread;
    void saveRecord('rec', { ...rule, spread });
    toast(spread ? `Setting aside for ${rule.t.desc}` : `${rule.t.desc} counts when it is paid`, () =>
      saveRecord('rec', rule),
    );
    $(`[data-sas="${CSS.escape(rule.id)}"]`).focus();
  });
}
