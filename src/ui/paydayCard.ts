import { countDuePaychecks, duePaychecks } from '../app/repeating.ts';
import { parseDate, shortDate } from '../lib/dates.ts';
import { $, esc } from '../lib/dom.ts';
import { money } from '../lib/format.ts';
import { roundCents } from '../lib/numbers.ts';
import { assetAccounts } from '../model/balances.ts';
import { splitAmounts } from '../model/paychecks.ts';
import { paydayFor } from '../model/schedule.ts';
import { clock } from '../state/clock.ts';
import { isLoaded } from '../state/loadRecords.ts';
import { deleteRecord, saveRecord } from '../state/records.ts';
import { screen } from '../state/screen.ts';
import { session } from '../state/session.ts';
import { readSplit, setSplitRows, splitBox, splitProblem, splitToRows } from './splitEditor.ts';
import { toast } from './toast.ts';

export function drawPaydayCard() {
  const el = $('#pdc'),
    q = session.key && isLoaded() ? duePaychecks()[0] : null;
  if (!q) {
    el.hidden = true;
    if (screen.paydayKey) {
      el.innerHTML = '';
      screen.paydayKey = '';
    }
    return;
  }
  const { r, x } = q,
    A = assetAccounts(),
    k = [r.id, x, ...A.map((a) => a.id + a.name)].join('|');
  el.hidden = false;
  if (k === screen.paydayKey) return;
  screen.paydayKey = k;
  const w = paydayFor(r, x),
    t = r.t || {},
    more = countDuePaychecks() - 1,
    wd = parseDate(x).getDay();
  el.innerHTML = `<h2>Payday. How much came in?</h2><p class="mute">${esc(t.src || 'Paycheck')} for ${shortDate(x)}${w !== x ? `, paid ${shortDate(w)} because ${shortDate(x)} is a ${wd === 0 || wd === 6 ? 'weekend' : 'bank holiday'}` : ''}.${more > 0 ? ` ${more} more to enter after this.` : ''}</p>
 <div class="pdf"><label>Take-home<input id="pd-net" type="number" step="0.01" min="0" inputmode="decimal" placeholder="${+t.net ? `about ${esc(t.net)}` : '0.00'}"></label><label>Before taxes (optional)<input id="pd-gross" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0.00"></label><label>Date it arrived<input id="pd-date" type="date" value="${w}"></label><label>Goes into<select id="pd-to"><option value="">Not tracked</option>${A.map((a) => `<option value="${esc(a.id)}"${a.id === t.to ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>${splitBox('pd')}</div>
 <p class="neg" id="pd-e" role="alert"></p><div class="row"><button type="button" class="pri" id="pd-go">Add paycheck</button><button type="button" id="pd-skip">Skip this one</button></div>`;
  setSplitRows('pd', splitToRows(t.split));
  $('#pd-go').onclick = async () => {
    const net = roundCents(+$('#pd-net').value || 0),
      g = roundCents(+$('#pd-gross').value || 0),
      date = $('#pd-date').value,
      m = !(net > 0)
        ? 'Enter how much came in.'
        : g && g < net
          ? 'Before taxes should be more than take-home.'
          : !date || date > clock.today
            ? 'Pick the day it arrived.'
            : splitProblem('pd', net);
    if (m) return ($('#pd-e').textContent = m);
    const split = splitAmounts(readSplit('pd'), net),
      id = `r${r.id}_${x.replace(/-/g, '')}`,
      to = $('#pd-to').value;
    $('#pd-go').disabled = true; // same id on every device, so answering twice can't count twice
    await saveRecord('pay', {
      id,
      date,
      src: t.src || '',
      gross: g || net,
      tax: g ? roundCents(g - net) : 0,
      net,
      to,
      ...(split.length ? { split } : {}),
      rec: r.id,
    });
    await saveRecord('rec', { ...r, last: x });
    toast(`Paycheck added · ${money(net)} take-home`, async () => {
      await deleteRecord('pay', id, false);
      await saveRecord('rec', r);
    });
  };
  $('#pd-skip').onclick = async () => {
    await saveRecord('rec', { ...r, last: x });
    toast('Skipped', () => saveRecord('rec', r));
  };
}
