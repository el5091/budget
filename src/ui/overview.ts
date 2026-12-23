import { shortDate } from '../lib/dates.ts';
import { $, esc, setHtml } from '../lib/dom.ts';
import { money, moneyWhole } from '../lib/format.ts';
import { BUCKETS, CATEGORY_BY_KEY } from '../model/buckets.ts';
import { getTargets, targetAmount } from '../model/targets.ts';
import { inViewedMonth } from '../state/clock.ts';
import { records } from '../state/records.ts';

/* overview: buckets at a glance, latest entries */
export function drawOverview(M) {
  const T = getTargets();
  setHtml(
    $('#ov-b'),
    BUCKETS.map((c) => {
      const v = M.by[c.k],
        t = targetAmount(T, c.k, M.n),
        over = t > 0 && v > t && (c.k === 'needs' || c.k === 'wants');
      return `<div class="ob"><div><span class="chip"><i style="background:${c.c}"></i>${c.n}</span><span><b class="num${over ? ' neg' : ''}">${moneyWhole(v)}</b>${t ? ` <span class="mute">of ${moneyWhole(t)}</span>` : ''}</span></div><div class="trk"><div class="f" style="background:${c.c};width:${t ? Math.min(100, (v / t) * 100) : v ? 100 : 0}%"></div></div></div>`;
    }).join(''),
  );
  const R = [
    ...M.P.map((p) => ({
      k: 'pay',
      id: p.id,
      d: p.date,
      n: p.src || 'Paycheck',
      s: 'Paycheck',
      a: '+' + money(p.net),
    })),
    ...records.exp
      .filter((e) => inViewedMonth(e.date))
      .map((e) => ({
        k: 'exp',
        id: e.id,
        d: e.date,
        n: e.desc,
        s: (CATEGORY_BY_KEY[e.cat] || BUCKETS[0]).n,
        a: money(e.amt),
      })),
  ]
    .sort((x, y) => y.d.localeCompare(x.d))
    .slice(0, 6);
  setHtml(
    $('#ov-r'),
    R.length
      ? R.map(
          (r) =>
            `<div class="rc" data-ed="${r.k}:${esc(r.id)}"><span><b>${esc(r.n)}</b><small>${shortDate(r.d)} · ${esc(r.s)}</small></span><span class="num">${r.a}</span></div>`,
        ).join('')
      : '<p class="mute">Nothing logged this month.</p>',
  );
}
