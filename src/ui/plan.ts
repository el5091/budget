import { $ } from '../lib/dom.ts';
import { moneyWhole } from '../lib/format.ts';
import { monthStats, viewedMonthStats } from '../model/balances.ts';
import { BUCKETS } from '../model/buckets.ts';
import { getTargets, targetAmount } from '../model/targets.ts';
import { clock } from '../state/clock.ts';
import { records, saveRecord } from '../state/records.ts';
import { stepper } from './stepper.ts';
import { toast } from './toast.ts';

export function drawPlan(M) {
  const T = getTargets(),
    L = 2 * Math.PI * 72;
  let off = 0,
    s = '';
  if (!M.sp) s = `<circle cx="100" cy="100" r="72" fill="none" stroke="var(--line)" stroke-width="22"/>`;
  else
    for (const c of BUCKETS) {
      const v = M.by[c.k];
      if (!v) continue;
      const len = (v / M.sp) * L,
        g = len > 4 ? 2 : 0;
      s += `<circle cx="100" cy="100" r="72" fill="none" stroke="${c.c}" stroke-width="22" stroke-dasharray="${len - g} ${L - len + g}" stroke-dashoffset="${-off}" transform="rotate(-90 100 100)"/>`;
      off += len;
    }
  $('#donut').innerHTML =
    s +
    `<text x="100" y="104" text-anchor="middle" class="d-v">${moneyWhole(M.sp)}</text><text x="100" y="126" text-anchor="middle" class="d-l">spent</text>`;
  const tv = BUCKETS.map((c) => targetAmount(T, c.k, M.n)),
    mx = Math.max(1, ...tv, ...BUCKETS.map((c) => M.by[c.k]));
  BUCKETS.forEach((c, i) => {
    const a = M.by[c.k],
      t = tv[i],
      inp = $(`#t-${c.k}`),
      fl = T['m_' + c.k] === 'amt',
      has = fl || M.n > 0;
    if (document.activeElement !== inp) inp.value = T[c.k];
    inp.max = fl ? '' : '100';
    $(`#b-${c.k}-u`).textContent = fl ? '$' : '%';
    $(`#b-${c.k}-a`).textContent = moneyWhole(a);
    $(`#b-${c.k}-t`).textContent = has ? `of ${moneyWhole(t)}${fl ? ' flat' : ''}` : '';
    $(`#b-${c.k}-f`).style.width = (a / mx) * 100 + '%';
    const kk = $(`#b-${c.k}-k`);
    kk.style.left = `calc(${(t / mx) * 100}% - 1px)`;
    kk.style.display = has ? '' : 'none';
    const n = $(`#b-${c.k}-n`),
      d = t - a,
      save = c.k === 'savings' || c.k === 'invest';
    n.className = 'mute';
    if (!has) n.textContent = 'Add a paycheck to see what this comes to, or switch to $ amounts.';
    else if (save)
      n.textContent =
        d > 0
          ? `${moneyWhole(d)} still to move this month`
          : `Target hit${d < 0 ? `, ${moneyWhole(-d)} extra` : ''}`;
    else if (d >= 0)
      n.textContent = `${moneyWhole(d)} left — about ${moneyWhole(d / Math.max(1, daysLeftInMonth()))} a day`;
    else {
      n.textContent = `${moneyWhole(-d)} over target`;
      n.className = 'neg';
    }
  });
  document.querySelectorAll('.seg button').forEach((b) =>
    b.setAttribute(
      'aria-pressed',
      BUCKETS.every((c) => (T['m_' + c.k] === 'amt') === (b.dataset.m === 'amt')),
    ),
  );
  const plan = tv.reduce((a, b) => a + b, 0),
    bs = $('#b-sum'),
    allPct = BUCKETS.every((c) => T['m_' + c.k] !== 'amt'),
    ps = BUCKETS.reduce((s, c) => s + (T['m_' + c.k] === 'amt' ? 0 : +T[c.k] || 0), 0);
  bs.className = 'mute';
  if (allPct && ps !== 100) {
    bs.textContent = `Targets add up to ${ps}% — adjust to 100%.`;
    bs.className = 'neg';
  } else if (!M.n)
    bs.textContent = allPct
      ? 'Targets are shares of take-home — add a paycheck to see amounts.'
      : `Flat targets: ${moneyWhole(plan)} a month. Percent targets fill in once a paycheck is logged.`;
  else if (plan > M.n + 0.5) {
    bs.textContent = `Targets plan ${moneyWhole(plan)} — ${moneyWhole(plan - M.n)} more than take-home.`;
    bs.className = 'neg';
  } else
    bs.textContent = `Targets plan ${moneyWhole(plan)} of ${moneyWhole(M.n)} take-home${M.n - plan > 0.5 ? ` · ${moneyWhole(M.n - plan)} unplanned` : ''}.`;
}

/* % or $ for every target at once. `was` remembers both sides, so switching there and back changes nothing. */
export function setTargetUnits(amt) {
  const T = getTargets(),
    fl = (k) => T['m_' + k] === 'amt',
    ks = BUCKETS.map((c) => c.k);
  if (ks.every((k) => fl(k) === amt)) return;
  const lastPay = [...records.pay].sort((a, b) => b.date.localeCompare(a.date))[0],
    n = viewedMonthStats().n || (lastPay ? monthStats(lastPay.date.slice(0, 7)).n : 0),
    v = (k) => +T[k] || 0;
  if (amt) {
    const pct = {};
    for (const k of ks) {
      pct[k] = fl(k) ? (n ? Math.round((v(k) / n) * 100) : 0) : v(k);
      if (!fl(k)) T[k] = Math.round((n * v(k)) / 100);
    }
    T.was = { pct, amt: Object.fromEntries(ks.map((k) => [k, v(k)])) };
    if (!n) toast('Enter a dollar amount for each bucket');
  } else {
    const w = T.was,
      all = ks.every(fl),
      tot = ks.reduce((s, k) => s + v(k), 0),
      base = n || tot;
    if (all && w && w.pct && w.amt && ks.every((k) => +w.amt[k] === v(k)))
      for (const k of ks) T[k] = +w.pct[k] || 0;
    else if (base) {
      const ex = ks.map((k) => (fl(k) ? (v(k) / base) * 100 : v(k))),
        out = ex.map(Math.round);
      if (Math.abs(ex.reduce((s, x) => s + x, 0) - 100) < 0.5) {
        let off = 100 - out.reduce((s, x) => s + x, 0);
        while (off) {
          const g = ex.map((x, i) => (x - out[i]) * Math.sign(off)),
            i = g.indexOf(Math.max(...g));
          out[i] += Math.sign(off);
          off -= Math.sign(off);
        }
      }
      ks.forEach((k, i) => (T[k] = Math.min(100, out[i])));
    }
    delete T.was;
  }
  for (const k of ks) T['m_' + k] = amt ? 'amt' : 'pct';
  T.id = 'targets';
  saveRecord('cfg', T);
}

export function daysLeftInMonth() {
  if (clock.month !== clock.today.slice(0, 7)) return 1;
  const [y, m] = clock.month.split('-').map(Number);
  return new Date(y, m, 0).getDate() - clock.now.getDate() + 1;
}

export function initPlan() {
  /* buckets */
  $('#bars').innerHTML = BUCKETS.map(
    (
      c,
    ) => `<div class="brow"><div class="t"><span class="chip"><i style="background:${c.c}"></i>${c.n}</span><span><span class="num" id="b-${c.k}-a">$0</span> <span class="mute" id="b-${c.k}-t"></span></span></div>
 <div class="pct">${stepper(`id="t-${c.k}" aria-label="${c.n} target"`, c.n)}<span class="mute" id="b-${c.k}-u">%</span></div>
 <div class="trk"><div class="f" id="b-${c.k}-f" style="background:${c.c}"></div><div class="tk" id="b-${c.k}-k"></div></div>
 <p class="mute" id="b-${c.k}-n" style="grid-column:1/-1;font-size:14px"></p></div>`,
  ).join('');
  for (const c of BUCKETS)
    $(`#t-${c.k}`).addEventListener('change', (e) => {
      const T = getTargets(),
        v = Math.max(0, +e.target.value || 0);
      T[c.k] = T['m_' + c.k] === 'amt' ? Math.round(v * 100) / 100 : Math.min(100, v);
      T.id = 'targets';
      saveRecord('cfg', T);
    });
}
