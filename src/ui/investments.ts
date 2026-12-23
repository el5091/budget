import { prices, quoteDay, refreshPrices } from '../app/prices.ts';
import { addDays, parseDate, shortDate, toIsoDate } from '../lib/dates.ts';
import { $, esc } from '../lib/dom.ts';
import { changeHtml, formatShares, money } from '../lib/format.ts';
import { balanceOf } from '../model/balances.ts';
import { holdingValue, latestPrices, ownedHoldings, quoteFor } from '../model/holdings.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { chartRange } from '../state/screen.ts';
import { session } from '../state/session.ts';
import { chartAxis, chartScale } from './chart.ts';

export function drawInvestments() {
  const H = ownedHoldings().filter((h) => h.sh > 0),
    Wt = records.hold.filter((h) => h.watch),
    v = H.reduce((s, h) => s + holdingValue(h), 0),
    pv = H.reduce((s, h) => {
      const q = quoteFor(h.sym);
      return s + (q ? h.sh * (q.pc || q.p) : holdingValue(h));
    }, 0);
  const any = session.key && (H.length || Wt.length),
    newest = [...H, ...Wt]
      .map((h) => quoteFor(h.sym))
      .filter((q) => q && q.t)
      .sort((x, y) => y.t - x.t)[0];
  $('#iv-e').hidden = !!any;
  $('#iv-b').hidden = !any;
  $('#iv-v').textContent = money(v);
  $('#iv-d').innerHTML = H.length ? `${changeHtml(v - pv, pv)} ${quoteDay(newest)}` : '';
  const L = latestPrices(),
    bad = prices.notFound.filter((s) => records.hold.some((h) => h.sym === s && (h.watch || h.sh > 0)));
  $('#iv-m').textContent = [
    prices.error,
    bad.length ? `No price found for ${bad.join(', ')}. Tap it to type one in.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  $('#iv-r').disabled = prices.busy;
  $('#iv-r').textContent = prices.busy ? 'Checking…' : 'Refresh prices';
  $('#iv-t').textContent =
    any && L && L.at
      ? `Prices checked ${toIsoDate(new Date(L.at)) === clock.today ? '' : shortDate(toIsoDate(new Date(L.at))) + ', '}${new Date(L.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. Only ticker symbols are looked up, never your shares or balances.`
      : '';
  const rowH = (h) => {
    const q = quoteFor(h.sym),
      x = holdingValue(h),
      c = h.cost != null ? +h.cost : null;
    return `<div class="hr" data-ed="hold:${esc(h.id)}"><b>${esc(h.sym)}</b> <span class="mute">${formatShares(h.sh)} share${+h.sh === 1 ? '' : 's'}${q ? ` · ${money(q.p)}` : ''}</span> <span class="num">${money(x)}</span> <span class="hd1">${q ? `${changeHtml(h.sh * (q.p - (q.pc || q.p)), h.sh * (q.pc || q.p))} ${quoteDay(q)}` : 'No price yet'}</span> <span class="hd2">${c != null ? `${changeHtml(x - c, c)} since you bought` : '<span class="mute">Tap to add what you paid</span>'}</span></div>`;
  };
  const by = {};
  for (const h of H) (by[h.acct] = by[h.acct] || []).push(h);
  $('#iv-l').innerHTML = !any
    ? ''
    : Object.entries(by)
        .map(([id, L]) => {
          const a = records.acct.find((x) => x.id === id),
            s = L.reduce((t, h) => t + holdingValue(h), 0),
            cash = a ? balanceOf(a) - s : 0;
          return `<div class="hg"><div class="hgt"><h3>${a ? esc(a.name) : 'Not in an account'}</h3><p class="mute">${a ? `Shares ${money(s)} · Cash ${cash < -0.005 ? '−' : ''}${money(Math.abs(cash))}` : 'Not counted in net worth'}</p></div>${L.sort(
            (x, y) => holdingValue(y) - holdingValue(x),
          )
            .map(rowH)
            .join('')}</div>`;
        })
        .join('') +
      (Wt.length
        ? `<div class="hg"><div class="hgt"><h3>Watching</h3><p class="mute">Not yours, just followed</p></div>${Wt.sort(
            (x, y) => (x.sym < y.sym ? -1 : 1),
          )
            .map((h) => {
              const q = quoteFor(h.sym);
              return `<div class="hr w"><b>${esc(h.sym)}</b> <span class="num">${q ? money(q.p) : '—'}</span> <span class="hd1">${q ? `${changeHtml(q.p - (q.pc || q.p), q.pc || q.p)} ${quoteDay(q)}` : 'No price yet'}</span> <button class="x" data-del="hold:${esc(h.id)}" aria-label="Stop watching ${esc(h.sym)}">×</button></div>`;
            })
            .join('')}</div>`
        : '');
  drawInvestmentChart(any && H.length);
}

export function drawInvestmentChart(on) {
  const c = $('#iv-c'),
    g = $('#iv-g'),
    from = addDays(clock.today, -chartRange.investments),
    D = on
      ? records.mkt
          .filter((x) => x.d && x.d >= from && x.d <= clock.today)
          .sort((a, b) => (a.d < b.d ? -1 : 1))
      : [];
  $('#iv-cw').hidden = !on;
  if (D.length < 2) {
    c.innerHTML = '';
    c.style.height = '0';
    g.innerHTML = on
      ? '<span class="mute">Your line starts today and grows each day you open the app.</span>'
      : '';
    return;
  }
  const z = D[D.length - 1];
  g.innerHTML = `${changeHtml(z.g - D[0].g)} ${D[0].d > addDays(from, 1) && chartRange.investments > 7 ? `since ${shortDate(D[0].d)}` : { 7: 'this week', 30: 'this month', 365: 'this year' }[chartRange.investments]}`;
  const w = Math.max(260, c.clientWidth || 600),
    h = 220,
    pl = 58,
    vs = D.map((x) => +x.v);
  let lo = Math.min(...vs),
    hi = Math.max(...vs),
    st;
  const m = (hi - lo) * 0.15 || hi * 0.05 || 1;
  [lo, hi, st] = chartScale(Math.max(0, lo - m), hi + m);
  const t0 = +parseDate(D[0].d),
    t1 = +parseDate(z.d),
    X = (x) => pl + 12 + ((+parseDate(x.d) - t0) / (t1 - t0)) * (w - pl - 40),
    Y = (x) => h - 24 - ((x.v - lo) / (hi - lo || 1)) * (h - 44),
    pts = D.map((x) => `${X(x)},${Y(x)}`).join(' ');
  c.setAttribute('viewBox', `0 0 ${w} ${h}`);
  c.style.height = h + 'px';
  c.innerHTML =
    chartAxis(w, h, pl, lo, hi, st) +
    `<polygon points="${X(D[0])},${h - 24} ${pts} ${X(z)},${h - 24}" fill="var(--v)" opacity=".12"/><polyline points="${pts}" fill="none" stroke="var(--v)" stroke-width="3" stroke-linejoin="round"/>` +
    (D.length <= 31 ? D : [z])
      .map(
        (x) =>
          `<circle cx="${X(x)}" cy="${Y(x)}" r="${x === z ? 5 : 3.5}" fill="${x === z ? 'var(--v)' : 'var(--bg)'}" stroke="var(--v)" stroke-width="2" data-tip="${shortDate(x.d)} · ${money(x.v)}"/>`,
      )
      .join('') +
    `<text x="${X(D[0])}" y="${h - 4}" class="ax">${shortDate(D[0].d)}</text><text x="${X(z)}" y="${h - 4}" text-anchor="end" class="ax">${shortDate(z.d)}</text>`;
}

export function initInvestments() {
  document.querySelectorAll('#iv-rng button').forEach(
    (b) =>
      (b.onclick = () => {
        chartRange.investments = +b.dataset.iv;
        document.querySelectorAll('#iv-rng button').forEach((x) => x.setAttribute('aria-pressed', x === b));
        drawInvestments();
      }),
  );
  $('#iv-r').onclick = () => refreshPrices(true);
  document.addEventListener('visibilitychange', () => refreshPrices());
}
