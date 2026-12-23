import { $, esc } from '../lib/dom.ts';
import { money } from '../lib/format.ts';
import { roundCents, sumBy } from '../lib/numbers.ts';
import { ACCOUNT_TYPES, LIABILITY_TYPES } from '../model/accountTypes.ts';
import { assetAccounts } from '../model/balances.ts';
import { splitAmounts } from '../model/paychecks.ts';
import { screen } from '../state/screen.ts';
import { filledAccounts } from './setup.ts';

/* split editor, used by setup (su), the paycheck form (p), the edit window (ed) and the payday card (pd).
   The main account select is #<key>-to and gets whatever the rows leave over. */
export const splitEditors = {};

export const splitBox = (k) => `<div class="spl full" id="${k}-spl"></div>`;

export const splitToRows = (v) =>
  (v || []).map((x) => (x.pct != null ? { to: x.to, v: x.pct, u: 'pct' } : { to: x.to, v: x.amt, u: 'amt' }));

export const usedRows = (k) => splitEditors[k].rows.filter((r) => r.to || +r.v > 0);

export function setSplitRows(k, rows) {
  splitEditors[k].rows = rows;
  drawSplit(k);
}

export function drawSplit(k) {
  const el = $(`#${k}-spl`);
  if (!el) return;
  const A = (splitEditors[k].ac || assetAccounts)(),
    R = splitEditors[k].rows;
  for (const r of R) if (!A.some((a) => a.id === r.to)) r.to = '';
  el.hidden = A.length < 2 && !R.length;
  el.innerHTML =
    R.map(
      (r, i) =>
        `<div class="spr"><select id="${k}-s${i}-to" data-sp="${k}:${i}:to" aria-label="Part of it goes to"><option value="">Choose account</option>${A.map((a) => `<option value="${esc(a.id)}"${a.id === r.to ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select><input id="${k}-s${i}-v" data-sp="${k}:${i}:v" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0" aria-label="How much" value="${esc(r.v)}"><span class="sgu"><button type="button" data-spu="${k}:${i}:amt" aria-label="Dollars" aria-pressed="${r.u !== 'pct'}">$</button><button type="button" data-spu="${k}:${i}:pct" aria-label="Percent of the check" aria-pressed="${r.u === 'pct'}">%</button></span><button type="button" class="x" data-spx="${k}:${i}" aria-label="Remove this part">×</button></div>`,
    ).join('') +
    `<button type="button" class="sg" id="${k}-sadd" data-spa="${k}">${R.length ? 'Split with another account' : 'Split across accounts'}</button><p class="mute" id="${k}-snote"></p>`;
  drawSplitNote(k);
}

export const readSplit = (k) =>
  usedRows(k).map((r) => (r.u === 'pct' ? { to: r.to, pct: +r.v } : { to: r.to, amt: roundCents(+r.v) }));

export const splitTotal = (k, net) => sumBy(splitAmounts(readSplit(k), net), 'amt');

export function drawSplitNote(k) {
  const e = $(`#${k}-snote`);
  if (!e) return;
  const s = $(`#${k}-to`),
    o = s && s.selectedOptions[0],
    n = splitEditors[k].net();
  e.textContent = !splitEditors[k].rows.length
    ? ''
    : `${s && s.value ? o.textContent : 'The part that is not tracked'} gets the rest${n ? ': ' + money(n - splitTotal(k, n)) : ''}`;
}

export function splitProblem(k, net) {
  const U = usedRows(k),
    main = ($(`#${k}-to`) || {}).value,
    ids = [main, ...U.map((r) => r.to)].filter(Boolean);
  if (U.some((r) => !r.to)) return 'Choose an account for each part of the split.';
  if (U.some((r) => !(+r.v > 0))) return 'Enter how much goes to each part of the split.';
  if (new Set(ids).size < ids.length) return 'Each account can only be in the split once.';
  return U.reduce((s, r) => s + (r.u === 'pct' ? +r.v : 0), 0) > 100 ||
    (net > 0 && splitTotal(k, net) > net + 0.005)
    ? 'The split adds up to more than the take-home.'
    : '';
}

export const splitTarget = (e, a) => {
  const b = e.target.closest(`[data-${a}]`);
  return b ? b.dataset[a].split(':') : null;
};

export function initSplitEditor() {
  splitEditors.p = { rows: [], net: () => +$('#p-net').value || 0 };
  splitEditors.ed = { rows: [], net: () => +($('#ed-net') || {}).value || 0 };
  splitEditors.pd = { rows: [], net: () => +($('#pd-net') || {}).value || 0 };
  splitEditors.su = {
    rows: [],
    net: () => +($('#su-net') || {}).value || 0,
    ac: () =>
      screen.setup
        ? filledAccounts()
            .filter((r) => !LIABILITY_TYPES.has(r.type))
            .map((r) => ({ id: r.id, name: r.name || ACCOUNT_TYPES[r.type][0] }))
        : [],
  };
  for (const ev of ['input', 'change'])
    document.addEventListener(ev, (e) => {
      const q = splitTarget(e, 'sp');
      if (q) splitEditors[q[0]].rows[q[1]][q[2]] = e.target.value;
      const m = (e.target.id || '').match(/^(su|p|ed|pd)-/);
      if (m) drawSplitNote(m[1]);
    });
  document.addEventListener('click', (e) => {
    const u = splitTarget(e, 'spu'),
      x = splitTarget(e, 'spx'),
      n = splitTarget(e, 'spa');
    if (u) {
      splitEditors[u[0]].rows[u[1]].u = u[2];
      drawSplit(u[0]);
    } else if (x) {
      splitEditors[x[0]].rows.splice(+x[1], 1);
      drawSplit(x[0]);
    } else if (n) {
      splitEditors[n[0]].rows.push({ to: '', v: '', u: 'amt' });
      drawSplit(n[0]);
    }
  });
}
