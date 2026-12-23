import { shortDate } from '../lib/dates.ts';
import { $, esc, setHtml } from '../lib/dom.ts';
import { money } from '../lib/format.ts';
import { sumBy } from '../lib/numbers.ts';
import { isLiability } from '../model/accountTypes.ts';
import { accountName, defaultAccountId } from '../model/balances.ts';
import { daysSince } from '../state/clock.ts';
import { records } from '../state/records.ts';

export function drawIous() {
  const keep = {};
  document.querySelectorAll('#ot select').forEach((x) => (keep[x.id] = x.value));
  const R = [...records.owed].sort(
    (a, b) => (a.paid ? 1 : 0) - (b.paid ? 1 : 0) || String(a.date).localeCompare(String(b.date)),
  );
  const op = R.filter((o) => !o.paid);
  $('#o-tot').textContent = money(sumBy(op, 'amt'));
  const old = op.filter((o) => o.date && daysSince(o.date) > 30);
  $('#o-sub').textContent = op.length
    ? `${op.length} open${old.length ? ` · ${old.length} older than 30 days` : ''} · tap one to edit`
    : 'Nobody owes you anything.';
  const A = records.acct.filter((a) => !isLiability(a)),
    dch = defaultAccountId(),
    opts = A.map(
      (a) => `<option value="${esc(a.id)}"${a.id === dch ? ' selected' : ''}>${esc(a.name)}</option>`,
    ).join('');
  setHtml(
    $('#ot'),
    R.length
      ? R.map((o) => {
          const d = o.date ? daysSince(o.date) : 0;
          return `<tr class="${o.paid ? 'paid' : ''}" data-ed="owed:${esc(o.id)}"><td class="a"><b>${esc(o.who)}</b></td><td class="m">${esc(o.note)}</td><td class="r b"><b>${money(o.amt)}</b></td><td class="m">${o.paid ? '' : d <= 0 ? 'Today' : d + ' days'}</td><td class="w">${o.paid ? `Repaid ${shortDate(o.paidDate)}${o.to ? ' → ' + esc(accountName(o.to)) : ''}` : `<span style="display:inline-flex;gap:6px;flex-wrap:wrap">${A.length ? `<select id="rto-${esc(o.id)}" aria-label="Deposit into">${opts}</select>` : ''}<button data-rep="${esc(o.id)}">Mark repaid</button></span>`}</td><td class="r z"><button class="x" data-del="owed:${esc(o.id)}" aria-label="Delete">×</button></td><td class="br"></td></tr>`;
        }).join('')
      : `<tr><td colspan="6" class="mute">Lent someone money? Tap Add IOU to track it.</td></tr>`,
  );
  for (const [id, v] of Object.entries(keep)) {
    const x = document.getElementById(id);
    if (x && [...x.options].some((o) => o.value === v)) x.value = v;
  }
}
