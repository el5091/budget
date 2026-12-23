import { MONTHS, addMonths, monthEnd } from '../lib/dates.ts';
import { $ } from '../lib/dom.ts';
import { moneyWhole } from '../lib/format.ts';
import { sumBy } from '../lib/numbers.ts';
import { monthStats, netWorth } from '../model/balances.ts';
import { BUCKETS } from '../model/buckets.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { chartRange } from '../state/screen.ts';
import { chartAxis, chartScale } from './chart.ts';

export function trendData() {
  const dates = [...records.pay.map((p) => p.date), ...records.exp.map((e) => e.date)].filter(Boolean).sort();
  if (!dates.length && !records.acct.length) return null;
  let first = addMonths(clock.month, -(chartRange.trends - 1));
  const f0 = dates[0] ? dates[0].slice(0, 7) : clock.month;
  if (f0 > first) first = f0;
  if (first > clock.month) first = clock.month;
  const out = [];
  for (let mo = first; mo <= clock.month; mo = addMonths(mo, 1)) {
    const end = mo === clock.today.slice(0, 7) ? clock.today : monthEnd(mo),
      st = monthStats(mo);
    out.push({ mo, nw: netWorth(end > clock.today ? clock.today : end), ...st });
  }
  return out;
}

export function drawTrends() {
  const D = trendData(),
    a = $('#tr-nw'),
    b = $('#tr-sp');
  if (!D || !D.length) {
    $('#tr-h').textContent = 'Trends';
    $('#tr-sub').textContent = 'Trends fill in as you log paychecks and expenses across months.';
    a.innerHTML = b.innerHTML = '';
    a.style.height = b.style.height = '0';
    return;
  }
  const d0 = D[0],
    dl = D[D.length - 1],
    ch = dl.nw - d0.nw,
    inc = D.filter((x) => x.n);
  $('#tr-h').textContent =
    D.length < 2
      ? 'Trends'
      : `Net worth ${ch >= 0 ? 'up' : 'down'} ${moneyWhole(Math.abs(ch))} since ${MONTHS[+d0.mo.slice(5) - 1]}`;
  $('#tr-sub').textContent = inc.length
    ? `Average month: ${moneyWhole(sumBy(inc, 'n') / inc.length)} take-home · ${moneyWhole(sumBy(D, 'sp') / D.length)} spent · ${Math.round((D.reduce((s, x) => s + x.by.savings + x.by.invest, 0) / Math.max(1, sumBy(inc, 'n'))) * 100)}% saved or invested.`
    : 'Log paychecks to see averages.';
  const lbl = (x, i, n) => (n > 8 && i % 2 && i !== n - 1 ? '' : MONTHS[+x.mo.slice(5) - 1]);
  {
    const w = Math.max(280, a.clientWidth || 500),
      h = 240,
      pl = 52,
      vs = D.map((x) => x.nw);
    let lo = Math.min(...vs),
      hi = Math.max(...vs);
    const pdg = (hi - lo) * 0.15 || Math.abs(hi) * 0.1 || 100;
    let st;
    [lo, hi, st] = chartScale(lo - pdg, hi + pdg);
    const X = (i) => (D.length < 2 ? pl + (w - pl) / 2 : pl + 12 + (i * (w - pl - 40)) / (D.length - 1)),
      Y = (v) => h - 24 - ((v - lo) / (hi - lo)) * (h - 44);
    const pts = D.map((x, i) => `${X(i)},${Y(x.nw)}`).join(' ');
    a.setAttribute('viewBox', `0 0 ${w} ${h}`);
    a.style.height = h + 'px';
    a.innerHTML =
      chartAxis(w, h, pl, lo, hi, st) +
      `<polygon points="${X(0)},${h - 24} ${pts} ${X(D.length - 1)},${h - 24}" fill="var(--v)" opacity=".12"/><polyline points="${pts}" fill="none" stroke="var(--v)" stroke-width="3" stroke-linejoin="round"/>` +
      D.map(
        (x, i) =>
          `<circle cx="${X(i)}" cy="${Y(x.nw)}" r="${i === D.length - 1 ? 5 : 3.5}" fill="${i === D.length - 1 ? 'var(--v)' : 'var(--bg)'}" stroke="var(--v)" stroke-width="2"/><text x="${X(i)}" y="${h - 4}" text-anchor="middle" class="ax">${lbl(x, i, D.length)}</text>`,
      ).join('') +
      `<text x="${Math.min(X(D.length - 1), w - 4)}" y="${Y(dl.nw) - 12}" text-anchor="end" class="axv">${moneyWhole(dl.nw)}</text>`;
  }
  {
    const w = Math.max(280, b.clientWidth || 500),
      h = 240,
      pl = 52;
    let hi, st;
    [, hi, st] = chartScale(0, Math.max(1, ...D.map((x) => Math.max(x.sp, x.n))) * 1.05);
    const step = (w - pl) / D.length,
      bw = Math.min(40, step * 0.6),
      X = (i) => pl + step * i + step / 2,
      Y = (v) => h - 24 - (v / hi) * (h - 44);
    b.setAttribute('viewBox', `0 0 ${w} ${h}`);
    b.style.height = h + 'px';
    b.innerHTML =
      chartAxis(w, h, pl, 0, hi, st) +
      D.map((x, i) => {
        let y = h - 24,
          s = '';
        for (const c of BUCKETS) {
          const v = x.by[c.k];
          if (!v) continue;
          const hh = (v / hi) * (h - 44);
          y -= hh;
          s += `<rect x="${X(i) - bw / 2}" y="${y}" width="${bw}" height="${Math.max(1, hh - 1)}" fill="${c.c}" data-tip="${MONTHS[+x.mo.slice(5) - 1]} ${c.n}: ${moneyWhole(v)}"/>`;
        }
        return (
          s +
          (x.n
            ? `<circle cx="${X(i)}" cy="${Y(x.n)}" r="5" fill="var(--bg)" stroke="var(--ink)" stroke-width="2.5" data-tip="Take-home ${moneyWhole(x.n)}"/>`
            : '') +
          `<text x="${X(i)}" y="${h - 4}" text-anchor="middle" class="ax">${lbl(x, i, D.length)}</text>`
        );
      }).join('');
  }
}

export function initTrends() {
  document.querySelectorAll('.rng button[data-r]').forEach(
    (b) =>
      (b.onclick = () => {
        chartRange.trends = +b.dataset.r;
        document
          .querySelectorAll('.rng button[data-r]')
          .forEach((x) => x.setAttribute('aria-pressed', x === b));
        drawTrends();
      }),
  );
}
