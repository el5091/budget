import { addMonths, shortDate } from '../lib/dates.ts';
import { $, esc, setHtml } from '../lib/dom.ts';
import { money, moneyWhole } from '../lib/format.ts';
import { sumBy } from '../lib/numbers.ts';
import { accountName } from '../model/balances.ts';
import { categoryChip } from '../model/buckets.ts';
import { paycheckAccountNames } from '../model/paychecks.ts';
import { clock, inViewedMonth } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { render } from './render.ts';

/* tables */
export let bucketFilter = 'all';

export function drawExpenses() {
  const q = $('#xq').value.trim().toLowerCase();
  const R = records.exp
    .filter(
      (e) =>
        inViewedMonth(e.date) &&
        (bucketFilter === 'all' || e.cat === bucketFilter) &&
        (!q || String(e.desc).toLowerCase().includes(q)),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  setHtml(
    $('#xt'),
    R.length
      ? R.map((e) => {
          const ac = [accountName(e.from), e.to ? '→ ' + accountName(e.to) : ''].filter(Boolean).join(' ');
          return `<tr data-ed="exp:${esc(e.id)}"><td class="m">${shortDate(e.date)}${e.rec ? ' ↻' : ''}</td><td class="a"><b>${esc(e.desc)}</b></td><td class="m">${categoryChip(e.cat)}</td><td class="m mute">${esc(ac)}</td><td class="r b"><b>${money(e.amt)}</b></td><td class="r z"><button class="x" data-del="exp:${esc(e.id)}" aria-label="Delete">×</button></td><td class="br"></td></tr>`;
        }).join('')
      : `<tr><td colspan="6" class="mute">No expenses${bucketFilter !== 'all' || q ? ' match' : ''} this month.</td></tr>`,
  );
  $('#x-tot').textContent = R.length ? `${R.length} entries · ${money(sumBy(R, 'amt'))} ·` : '';
  const h = [...new Set(records.exp.map((e) => e.desc))].slice(-60);
  $('#e-hist').innerHTML = h.map((d) => `<option value="${esc(d)}">`).join('');
}

export function drawPaychecks(M) {
  const R = [...M.P].sort((a, b) => b.date.localeCompare(a.date));
  setHtml(
    $('#pt'),
    R.length
      ? R.map(
          (p) =>
            `<tr data-ed="pay:${esc(p.id)}"><td class="m">${shortDate(p.date)}${p.rec ? ' ↻' : ''}</td><td class="a"><b>${esc(p.src || 'Paycheck')}</b></td><td class="r m"><span class="mo">Gross </span>${money(p.gross)}</td><td class="r m"><span class="mo">Taxes </span>${money(p.tax)}</td><td class="r b"><b>${money(p.net)}</b></td><td class="r m">${p.gross ? ((p.tax / p.gross) * 100).toFixed(1) + '%' : '—'}</td><td class="m mute">${paycheckAccountNames(p) ? '<span class="mo">→ </span>' : ''}${esc(paycheckAccountNames(p))}</td><td class="r z"><button class="x" data-del="pay:${esc(p.id)}" aria-label="Delete">×</button></td><td class="br"></td></tr>`,
        ).join('')
      : `<tr><td colspan="8" class="mute">No paychecks logged this month.</td></tr>`,
  );
  const Y = records.pay.filter((p) => p.date && p.date.slice(0, 4) === clock.month.slice(0, 4)),
    g = sumBy(Y, 'gross'),
    t = sumBy(Y, 'tax');
  $('#p-ytd').textContent = Y.length
    ? `${clock.month.slice(0, 4)} so far: ${moneyWhole(g)} gross · ${moneyWhole(t)} taxes (${g ? ((t / g) * 100).toFixed(1) : 0}%) · ${moneyWhole(sumBy(Y, 'net'))} take-home ·`
    : '';
}

export function initActivity() {
  $('#prev').onclick = () => {
    clock.month = addMonths(clock.month, -1);
    render();
  };
  $('#next').onclick = () => {
    clock.month = addMonths(clock.month, 1);
    render();
  };
  document.querySelectorAll('#xf button').forEach(
    (b) =>
      (b.onclick = () => {
        bucketFilter = b.dataset.f;
        document.querySelectorAll('#xf button').forEach((x) => x.setAttribute('aria-pressed', x === b));
        drawExpenses();
      }),
  );
  $('#xq').oninput = () => drawExpenses();
}
