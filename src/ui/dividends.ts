/* Dividends on a stock's page, and the window that adds one by hand. */
import { shortDate, yearOf } from '../lib/dates.ts';
import { $, $dialog, $input, $select, closest, esc, setHtml } from '../lib/dom.ts';
import { clearInputs, numberOf, onSubmit } from '../lib/forms.ts';
import { money } from '../lib/format.ts';
import { newId, roundCents, sumBy } from '../lib/numbers.ts';
import { findAccount } from '../model/balances.ts';
import { BY_HAND, cashIdOf, dividendTotal, dividendsOf } from '../model/dividends.ts';
import { ownedHoldings } from '../model/holdings.ts';
import { shownSymbol } from '../model/assets.ts';
import { moneyIn } from '../model/moneyIn.ts';
import type { Trade } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { deleteRecord, findRecord, saveRecords } from '../state/records.ts';
import type { Entry } from '../state/records.ts';
import { openStock } from '../state/screen.ts';
import { onLockScreen } from './lockScreen.ts';
import { toast } from './toast.ts';

const SHOWN = 6;

function rowHtml(dividend: Trade) {
  const day = `${shortDate(dividend.d)}, ${yearOf(dividend.d)}`;
  const amount = money(dividend.amt ?? 0);
  const source =
    dividend.key === BY_HAND
      ? `<button type="button" class="x" data-dvx="${esc(dividend.id)}" aria-label="Delete the dividend of ${amount} on ${day}">×</button>`
      : '<small class="mute">from your broker</small>';
  return `<li><span>${day}</span><b>${amount}</b>${source}</li>`;
}
export function dividendsHtml(symbol: string) {
  const all = dividendsOf(symbol);
  const older = all.slice(SHOWN);
  const rows = all.slice(0, SHOWN).map(rowHtml).join('');
  const rest = older.length
    ? `<li class="mute"><span>${older.length} older</span><b>${money(sumBy(older, (t) => t.amt ?? 0))}</b></li>`
    : '';
  const total = all.length ? `<b>${money(dividendTotal(symbol))}</b> so far` : 'None yet';
  return `<div class="dvs"><div class="hd"><div><h4>Dividends</h4><p>${total}</p></div><button type="button" id="dv-add">Add dividend</button></div><ul>${rows}${rest}</ul></div>`;
}

/** Whether the account holds cash the dividend could have gone to. */
function drawCash() {
  const account = findAccount($select('#dv-a').value);
  $('#dv-cw').hidden = !account;
  $('#dv-ct').textContent = account ? `Add it to the cash in ${account.name}` : '';
  $('#dv-cn').hidden = !account;
}
function open() {
  const symbol = openStock.symbol;
  const accounts = new Set(
    ownedHoldings()
      .filter((h) => h.sym === symbol)
      .map((h) => findAccount(h.acct))
      .filter((a) => a !== undefined),
  );
  $('#dv-t').textContent = `Dividend from ${shownSymbol(symbol)}`;
  $('#dv-e').textContent = '';
  clearInputs('#dv-m');
  $input('#dv-d').value = clock.today;
  setHtml(
    $('#dv-a'),
    [...accounts].map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('') ||
      '<option value="">Not tracked</option>',
  );
  $('#dv-aw').hidden = accounts.size < 2;
  $input('#dv-c').checked = true;
  drawCash();
  $dialog('#dv').showModal();
}

function save() {
  const amt = roundCents(numberOf('#dv-m'));
  const d = $input('#dv-d').value;
  const problem =
    (amt > 0 ? '' : 'Enter how much you got.') ||
    (d && d <= clock.today ? '' : 'Pick the day it was paid, today or before.');
  $('#dv-e').textContent = problem;
  if (problem) {
    return;
  }
  const sym = openStock.symbol;
  const acct = $select('#dv-a').value;
  const dividend: Trade = { id: newId(), acct, sym, d, k: 'div', sh: 0, amt, key: BY_HAND };
  const entries: Entry[] = [{ collection: 'trade', record: dividend }];
  if (findAccount(acct) && $input('#dv-c').checked) {
    const cash = {
      id: cashIdOf(dividend),
      date: d,
      ...moneyIn(`${shownSymbol(sym)} dividend`, amt, acct, false),
    };
    entries.push({ collection: 'pay', record: cash });
  }
  void saveRecords(entries);
  $dialog('#dv').close();
  toast(`${money(amt)} from ${shownSymbol(sym)} added`, () => {
    for (const { collection, record } of entries) {
      deleteRecord(collection, record.id);
    }
  });
}
/** Deletes one added by hand, with the money it brought. */
function remove(id: string) {
  const dividend = findRecord('trade', id);
  if (!dividend) {
    return;
  }
  const cash = findRecord('pay', cashIdOf(dividend));
  const entries: Entry[] = [
    { collection: 'trade', record: dividend },
    ...(cash ? [{ collection: 'pay' as const, record: cash }] : []),
  ];
  for (const { collection, record } of entries) {
    deleteRecord(collection, record.id);
  }
  toast('Dividend deleted', () => saveRecords(entries));
}

export function initDividends() {
  $('#st-own').addEventListener('click', (event) => {
    const id = closest(event, '[data-dvx]')?.dataset.dvx;
    if (id) {
      remove(id);
    } else if (closest(event, '#dv-add')) {
      open();
    }
  });
  $('#dv-a').addEventListener('change', drawCash);
  onSubmit('#dv-f', save, (problem) => {
    $('#dv-e').textContent = problem;
  });
  $('#dv-x').addEventListener('click', () => $dialog('#dv').close());
  onLockScreen(() => {
    clearInputs('#dv-m', '#dv-d');
    for (const selector of ['#dv-t', '#dv-a', '#dv-ct', '#dv-e']) {
      $(selector).textContent = '';
    }
  });
}
