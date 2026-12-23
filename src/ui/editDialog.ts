import { saveQuotes } from '../app/prices.ts';
import { addDays } from '../lib/dates.ts';
import { $, esc } from '../lib/dom.ts';
import { formatShares } from '../lib/format.ts';
import { roundCents } from '../lib/numbers.ts';
import { ACCOUNT_TYPES, LIABILITY_TYPES, isLiability } from '../model/accountTypes.ts';
import { accountName, balanceOf } from '../model/balances.ts';
import { CATEGORY_BY_KEY } from '../model/buckets.ts';
import { editHolding, quoteFor } from '../model/holdings.ts';
import { splitAmounts } from '../model/paychecks.ts';
import { FREQUENCIES, nextDate } from '../model/schedule.ts';
import { clock } from '../state/clock.ts';
import { deleteRecord, records, saveRecord } from '../state/records.ts';
import { screen } from '../state/screen.ts';
import {
  drawSplitNote,
  readSplit,
  setSplitRows,
  splitBox,
  splitProblem,
  splitToRows,
} from './splitEditor.ts';
import { toast } from './toast.ts';

/* edit dialog */
export const FIELDS = {
  date: ['Date', 'date'],
  desc: ['Description', 'text', 1],
  amt: ['Amount', 'num'],
  cat: ['Bucket', 'cat'],
  from: ['Paid from', 'acct', 1],
  to: ['Moves into or pays down', 'acct', 1],
  src: ['Source', 'text', 1],
  gross: ['Gross', 'num'],
  tax: ['Taxes + deductions', 'num'],
  net: ['Take-home', 'num'],
  who: ['Who', 'text'],
  note: ['For', 'text'],
  paid: ['Paid back', 'check'],
  paidDate: ['Paid back on', 'date'],
  name: ['Name', 'text', 1],
  type: ['Type', 'type'],
  bal: ['Balance right now', 'num'],
  freq: ['Repeats', 'freq'],
  next: ['Next date', 'date'],
  active: ['Active — keep logging this', 'check'],
  sh: ['Shares', 'any'],
  cps: ['Paid per share', 'any'],
  pnow: ['Price now', 'any', 1],
  sell: ['Sell this many', 'any'],
  sellp: ['Sale price', 'any'],
  split: ['', 'split'],
  vary: ['The amount varies — ask me each payday', 'check'],
  adj: ['Paid a day early before weekends and bank holidays', 'check'],
};

export const FIELDS_BY_KIND = {
  exp: ['date', 'desc', 'amt', 'cat', 'from', 'to'],
  pay: ['date', 'src', 'gross', 'tax', 'net', 'to', 'split'],
  owed: ['who', 'amt', 'date', 'note', 'paid', 'paidDate', 'to'],
  acct: ['name', 'type', 'bal'],
  hold: ['sh', 'cps', 'pnow', 'sell', 'sellp'],
  recexp: ['desc', 'amt', 'cat', 'from', 'to', 'freq', 'next', 'active'],
  recpay: ['src', 'gross', 'tax', 'net', 'to', 'split', 'freq', 'next', 'vary', 'adj', 'active'],
};

export const TITLES = {
  exp: 'Edit expense',
  pay: 'Edit paycheck',
  owed: 'Edit IOU',
  acct: 'Edit account',
  hold: 'Edit shares',
  rec: 'Edit repeating entry',
};

export function fieldHTML(f, v) {
  const [lab, t, full] = FIELDS[f],
    id = 'ed-' + f,
    opt = (o, l) =>
      `<option value="${esc(o)}"${String(v ?? '') === String(o) ? ' selected' : ''}>${esc(l)}</option>`;
  if (t === 'split') return splitBox('ed');
  if (t === 'check')
    return `<label class="ck"><input type="checkbox" id="${id}"${v ? ' checked' : ''}>${lab}</label>`;
  let inp;
  if (t === 'cat')
    inp = `<select id="${id}">${Object.values(CATEGORY_BY_KEY)
      .map((c) => opt(c.k, c.k === 'xfer' ? 'Transfer / card payment' : c.n))
      .join('')}</select>`;
  else if (t === 'acct')
    inp = `<select id="${id}">${opt('', 'Not tracked')}${records.acct.map((a) => opt(a.id, a.name)).join('')}</select>`;
  else if (t === 'type')
    inp = `<select id="${id}">${Object.entries(ACCOUNT_TYPES)
      .map(([k, x]) => opt(k, x[0]))
      .join('')}</select>`;
  else if (t === 'freq')
    inp = `<select id="${id}">${Object.entries(FREQUENCIES)
      .map(([k, x]) => opt(k, x))
      .join('')}</select>`;
  else
    inp = `<input id="${id}" type="${t === 'num' || t === 'any' ? 'number' : t}"${t === 'num' ? ' step="0.01" inputmode="decimal"' : t === 'any' ? ' step="any" min="0" inputmode="decimal"' : ''} value="${esc(v ?? '')}">`;
  return `<label${full ? ' class="full"' : ''}>${lab}${inp}</label>`;
}

export function openEditDialog(k, id) {
  const o = records[k].find((x) => x.id === id);
  if (!o) return;
  const sk = k === 'rec' ? 'rec' + (o.kind === 'pay' ? 'pay' : 'exp') : k,
    fields = FIELDS_BY_KIND[sk];
  const src =
    k === 'rec'
      ? { ...o.t, freq: o.freq, active: o.active !== false, next: nextDate(o), vary: !!o.vary, adj: !!o.adj }
      : k === 'acct'
        ? { ...o, bal: roundCents(balanceOf(o)) }
        : k === 'hold'
          ? {
              sh: formatShares(o.sh),
              cps: o.cost != null ? +(o.cost / o.sh).toFixed(4) : '',
              pnow: (quoteFor(o.sym) || {}).p || '',
              sell: '',
              sellp: (quoteFor(o.sym) || {}).p || '',
            }
          : o;
  screen.editing = { k, id, o, fields };
  $('#ed-t').textContent = k === 'hold' ? o.sym : TITLES[k];
  $('#ed-e').textContent = '';
  $('#ed-d').textContent = 'Delete';
  $('#ed-f').innerHTML = fields.map((f) => fieldHTML(f, src[f])).join('');
  if (fields.includes('split')) setSplitRows('ed', splitToRows(src.split));
  $('#ed-n').textContent =
    k === 'hold'
      ? `${accountName(o.acct) ? `Money from a sale stays in ${accountName(o.acct)} as cash. ` : ''}Bought more? Use Add stock with the same symbol. Change the share count here for reinvested dividends or a split.`
      : k === 'acct'
        ? isLiability(o)
          ? 'Set what you owe right now; past entries stay as they are.'
          : 'Set the actual balance right now, for interest, market moves or anything you did not log. Past entries stay as they are.'
        : k === 'rec'
          ? 'Changes apply from the next date on; entries already logged stay as they are. A next date in the past logs the missed ones.'
          : o.rec
            ? 'This was logged by a repeating entry — edits change only this one.'
            : '';
  if (k === 'pay' || sk === 'recpay') {
    const up = () => {
      $('#ed-net').value = roundCents((+$('#ed-gross').value || 0) - (+$('#ed-tax').value || 0));
      drawSplitNote('ed');
    };
    $('#ed-gross').oninput = up;
    $('#ed-tax').oninput = up;
  }
  if (k === 'acct') {
    const ty = $('#ed-type'),
      lb = ty.closest('.edf').querySelectorAll('label')[2];
    const f = () =>
      (lb.firstChild.textContent = LIABILITY_TYPES.has(ty.value)
        ? 'Amount owed right now'
        : 'Balance right now');
    ty.onchange = f;
    f();
  }
  $('#ed').showModal();
}

export let deleteArmedAt = 0;

export function initEditDialog() {
  $('#ed-c').onclick = () => $('#ed').close();
  $('#ed-s').onclick = () => {
    if (!screen.editing) return;
    const { k, o, fields } = screen.editing,
      v = {};
    const hasSp = fields.includes('split'),
      sp = hasSp ? readSplit('ed') : [],
      no = hasSp ? splitProblem('ed', +$('#ed-net').value || 0) : '';
    if (no) return ($('#ed-e').textContent = no);
    for (const f of fields) {
      const el = $('#ed-' + f),
        t = FIELDS[f][1];
      if (t === 'split') continue;
      v[f] =
        t === 'check'
          ? el.checked
          : t === 'num'
            ? roundCents(+el.value || 0)
            : t === 'any'
              ? +(+el.value || 0).toFixed(6)
              : el.value.trim();
    }
    let n;
    if (k === 'exp') {
      if (!v.desc || !(v.amt > 0)) return ($('#ed-e').textContent = 'Add a description and an amount.');
      n = { ...o, ...v };
    } else if (k === 'pay') {
      if (!(v.net > 0)) return ($('#ed-e').textContent = 'Take-home must be more than zero.');
      n = { ...o, ...v };
      delete n.split;
      if (sp.length) n.split = splitAmounts(sp, v.net);
    } else if (k === 'owed') {
      if (!v.who || !(v.amt > 0)) return ($('#ed-e').textContent = 'Add a name and an amount.');
      n = { ...o, ...v };
      if (n.paid && !n.paidDate) n.paidDate = clock.today;
      if (!n.paid) {
        delete n.paidDate;
      }
    } else if (k === 'hold') {
      n = editHolding(o, v);
      if (typeof n === 'string') return ($('#ed-e').textContent = n);
      const q = quoteFor(o.sym);
      if (v.pnow > 0 && v.pnow !== (q && q.p)) saveQuotes({ [o.sym]: { p: v.pnow, pc: v.pnow, t: 0 } });
    } else if (k === 'acct') {
      n = { ...o, name: v.name || o.name, type: v.type };
      n.open = roundCents(v.bal - balanceOf({ ...n, open: 0 }));
    } else {
      const { freq, active, next, vary, adj, ...t } = v;
      if (o.kind !== 'pay' && (!t.desc || !(t.amt > 0)))
        return ($('#ed-e').textContent = 'Add a description and an amount.');
      if (o.kind === 'pay' && !vary && !(t.net > 0))
        return ($('#ed-e').textContent = 'Take-home must be more than zero.');
      n = { ...o, t: { ...o.t, ...t }, active, freq };
      if (o.kind === 'pay') {
        n.vary = vary;
        n.adj = adj;
        delete n.t.split;
        if (sp.length) n.t.split = sp;
      }
      const nx = next || nextDate(o) || clock.today;
      if (freq !== o.freq || nx !== nextDate(o)) {
        n.start = nx;
        n.day = +nx.slice(8);
        n.last = addDays(nx, -1);
      }
    }
    saveRecord(k, n);
    $('#ed').close();
    toast('Saved', () => saveRecord(k, o));
  };
  $('#ed-d').onclick = () => {
    if (!screen.editing) return;
    if (Date.now() - deleteArmedAt > 4000) {
      deleteArmedAt = Date.now();
      $('#ed-d').textContent =
        screen.editing.k === 'acct' ? 'Tap again — entries keep their history' : 'Tap again to delete';
      return;
    }
    deleteArmedAt = 0;
    deleteRecord(screen.editing.k, screen.editing.id);
    $('#ed').close();
  };
}
