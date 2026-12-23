import { PRICE_ERRORS, fetchQuotes, priceErrorCode, saveQuotes } from '../app/prices.ts';
import { $ } from '../lib/dom.ts';
import { newId, roundCents } from '../lib/numbers.ts';
import { balanceOf } from '../model/balances.ts';
import { ownedHoldings, sharesValue } from '../model/holdings.ts';
import { TICKER_PATTERN } from '../model/validate.ts';
import { clock } from '../state/clock.ts';
import { deleteRecord, records, saveRecord } from '../state/records.ts';
import { session } from '../state/session.ts';
import { showAddError } from './addDialog.ts';
import { toast } from './toast.ts';

export function updateStockForm() {
  const w = $('#h-kind').value === 'watch';
  for (const e of document.querySelectorAll('.hown')) e.hidden = w;
  $('#h-inw').hidden = w || !$('#h-acct').value;
}

export let lookingUp = false;

export function initAddStock() {
  $('#h-kind').onchange = $('#h-acct').onchange = updateStockForm;
  $('#h-sym').addEventListener('input', () => {
    $('#h-pxw').hidden = true;
    $('#h-px').value = '';
    showAddError('');
  });
  $('#f-hold').onsubmit = async (e) => {
    e.preventDefault();
    if (lookingUp) return;
    const sym = $('#h-sym').value.trim().toUpperCase(),
      w = $('#h-kind').value === 'watch',
      n = +(+$('#h-sh').value || 0).toFixed(6),
      per = +$('#h-cost').value || 0,
      typed = +$('#h-px').value || 0,
      id = $('#h-acct').value,
      inn = $('#h-in').checked;
    if (!TICKER_PATTERN.test(sym)) return showAddError('Enter a ticker symbol, like AAPL.');
    if (!w && !(n > 0)) return showAddError('Enter how many shares you have.');
    if (w && records.hold.some((h) => h.sym === sym && (h.watch || h.sh > 0)))
      return showAddError(`${sym} is already on your list.`);
    const all = new Set(records.hold.filter((h) => h.watch || h.sh > 0).map((h) => h.sym));
    if (!all.has(sym) && all.size >= 30) return showAddError('The list holds up to 30 different stocks.');
    let q = null,
      why = '';
    if (typed > 0) q = { p: typed, pc: typed, t: 0 };
    else {
      lookingUp = true;
      showAddError('Looking up the price…');
      try {
        q = (await fetchQuotes([sym]))[sym] || null;
        if (!q) why = `No price found for ${sym}. Check the symbol, or type its price.`;
      } catch (x) {
        const c = priceErrorCode(x);
        why =
          c === 'setup'
            ? 'Automatic prices are not set up yet. Type its price for now.'
            : PRICE_ERRORS[c].split('. ')[0] + '. You can type its price for now.';
      } finally {
        lookingUp = false;
      }
      if (!session.key || !$('#add').open) return;
    }
    if (!q) {
      showAddError(why);
      $('#h-pxw').hidden = false;
      return;
    }
    await saveQuotes({ [sym]: q });
    const v = roundCents(n * q.p),
      a = records.acct.find((x) => x.id === id);
    let was = null,
      h;
    if (w) h = { id: newId(), sym, watch: true, sh: 0 };
    else {
      const cash = a ? Math.max(0, balanceOf(a) - sharesValue(id)) : 0,
        off = inn && a ? Math.min(v, roundCents(cash)) : 0;
      was = ownedHoldings().find((x) => x.sym === sym && x.acct === id && x.sh > 0);
      h = was
        ? {
            ...was,
            sh: +(+was.sh + n).toFixed(6),
            base: roundCents((+was.base || 0) + v),
            off: roundCents((+was.off || 0) + off),
          }
        : { id: newId(), sym, acct: id, sh: n, base: v, off, in: inn && !!a, since: clock.today };
      if (was ? was.cost != null : per > 0)
        h.cost = roundCents((was ? +was.cost : 0) + (per > 0 ? n * per : v));
    }
    await saveRecord('hold', h);
    const seen = records.hold.find((x) => x.watch && x.sym === sym);
    if (!w && seen) await deleteRecord('hold', seen.id, false);
    showAddError('');
    $('#add').close();
    for (const i of ['sym', 'sh', 'cost', 'px']) $('#h-' + i).value = '';
    $('#h-pxw').hidden = true;
    toast(w ? `Watching ${sym}` : `${sym} added`, () =>
      was ? saveRecord('hold', was) : deleteRecord('hold', h.id, false),
    );
  };
}
