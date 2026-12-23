import { $ } from '../lib/dom.ts';
import { moneyWhole } from '../lib/format.ts';
import { viewedMonthStats } from '../model/balances.ts';
import { BUCKETS } from '../model/buckets.ts';
import { isLoaded } from '../state/loadRecords.ts';

/* sankey */
export function drawMoneyFlow() {
  const svg = $('#sk'),
    w = Math.max(280, svg.clientWidth || 600);
  let M = viewedMonthStats();
  const ghost = !M.g && !M.sp,
    ske = $('#ske');
  ske.hidden = !ghost;
  if (ghost) {
    ske.textContent = isLoaded()
      ? 'Log a paycheck or expense to see where this month’s money goes.'
      : 'Loading…';
    M = { g: 100, t: 22, n: 78, sp: 78, by: { needs: 40, wants: 20, savings: 10, invest: 8 } };
  }
  const short = Math.max(0, M.sp - M.n),
    un = Math.max(0, M.n - M.sp);
  const N = [];
  if (M.g) N.push({ id: 'g', c: 0, v: M.g, n: 'Gross pay', f: 'var(--ink)' });
  if (M.t) N.push({ id: 't', c: 1, v: M.t, n: 'Taxes', f: 'url(#hat)', l: 'var(--g)' });
  if (M.n) N.push({ id: 'h', c: 1, v: M.n, n: 'Take-home', f: 'var(--ink)' });
  if (short > 0.005) N.push({ id: 's', c: 1, v: short, n: 'From balances', f: 'var(--v)' });
  for (const c of BUCKETS) if (M.by[c.k]) N.push({ id: c.k, c: 2, v: M.by[c.k], n: c.n, f: c.c });
  if (un > 0.005) N.push({ id: 'u', c: 2, v: un, n: 'Unassigned', f: 'var(--line)' });
  const L = [];
  if (M.t) L.push(['g', 't', M.t]);
  if (M.n) L.push(['g', 'h', M.n]);
  let hr = M.n;
  for (const c of BUCKETS) {
    const v = M.by[c.k];
    if (!v) continue;
    const a = Math.min(v, hr);
    if (a > 0.005) {
      L.push(['h', c.k, a]);
      hr -= a;
    }
    if (v - a > 0.005) L.push(['s', c.k, v - a]);
  }
  if (un > 0.005) L.push(['h', 'u', un]);
  const H = Math.round(Math.min(460, Math.max(w < 560 ? 360 : 280, w * 0.56))),
    gap = 24,
    nw = 12,
    lw = w < 560 ? 112 : 150;
  const xs = [0, Math.round((w - lw - nw) * 0.46), w - lw - nw];
  const cols = [0, 1, 2].map((c) => N.filter((n) => n.c === c)).filter((c) => c.length);
  const tot = Math.max(...cols.map((c) => c.reduce((s, n) => s + n.v, 0))),
    mx = Math.max(...cols.map((c) => c.length));
  const k = (H - gap * (mx - 1)) / tot;
  for (const c of cols) {
    const ch = c.reduce((s, n) => s + n.v * k, 0) + gap * (c.length - 1);
    let y = (H - ch) / 2;
    for (const n of c) {
      n.x = xs[n.c];
      n.y = y;
      n.h = Math.max(2, n.v * k);
      n.o = 0;
      n.i = 0;
      y += n.v * k + gap;
    }
  }
  const B = Object.fromEntries(N.map((n) => [n.id, n]));
  let p = '',
    r = '';
  for (const [a, b, v] of L) {
    const s = B[a],
      t = B[b];
    if (!s || !t) continue;
    const hh = v * k,
      y0 = s.y + s.o,
      y1 = t.y + t.i;
    s.o += hh;
    t.i += hh;
    const x0 = s.x + nw,
      x1 = t.x,
      m = (x0 + x1) / 2;
    p += `<path d="M${x0},${y0}C${m},${y0} ${m},${y1} ${x1},${y1}L${x1},${y1 + hh}C${m},${y1 + hh} ${m},${y0 + hh} ${x0},${y0 + hh}Z" fill="${ghost ? 'var(--line)' : t.l || t.f}" opacity="${ghost ? 0.6 : t.id === 'u' ? 0.9 : 0.3}"/>`;
  }
  for (const n of N) {
    if (ghost) {
      r += `<rect x="${n.x}" y="${n.y}" width="${nw}" height="${n.h}" rx="2" fill="var(--line)"/>`;
      continue;
    }
    r += `<rect x="${n.x}" y="${n.y}" width="${nw}" height="${n.h}" rx="2" fill="${n.f}"${n.id === 'u' ? ' stroke="var(--g)" stroke-dasharray="3 3"' : ''}/>`;
    const ly = n.y + n.h / 2;
    r += `<text x="${n.x + nw + 8}" y="${ly - 3}" class="sk-n">${n.n}</text><text x="${n.x + nw + 8}" y="${ly + 14}" class="sk-v">${moneyWhole(n.v)}</text>`;
  }
  svg.setAttribute('viewBox', `0 0 ${w} ${H}`);
  svg.style.height = H + 'px';
  svg.innerHTML = `<defs><pattern id="hat" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--g)"/><rect width="2.5" height="6" fill="var(--bg)"/></pattern></defs>${p}${r}`;
}
