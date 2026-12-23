import { refreshPrices, saveDailySnapshot } from '../app/prices.ts';
import { logRepeating, repeating } from '../app/repeating.ts';
import { MONTHS, addDays, shortDate, toIsoDate } from '../lib/dates.ts';
import { $ } from '../lib/dom.ts';
import { moneyWhole } from '../lib/format.ts';
import { viewedMonthStats } from '../model/balances.ts';
import { clock } from '../state/clock.ts';
import { isLoaded } from '../state/loadRecords.ts';
import { records } from '../state/records.ts';
import { session } from '../state/session.ts';
import { drawAccounts } from './accounts.ts';
import { drawExpenses, drawPaychecks } from './activity.ts';
import { drawChecklist } from './checklist.ts';
import { drawInvestments } from './investments.ts';
import { drawIous } from './iouList.ts';
import { drawMoneyFlow } from './moneyFlow.ts';
import { drawOverview } from './overview.ts';
import { drawPaydayCard } from './paydayCard.ts';
import { drawPlan } from './plan.ts';
import { drawRepeating } from './repeatingList.ts';
import { drawTrends } from './trends.ts';

export function refreshClock() {
  const n = new Date(),
    t = toIsoDate(n);
  if (t !== clock.today) {
    const was = clock.today.slice(0, 7);
    clock.now = n;
    clock.today = t;
    if (clock.month === was) clock.month = t.slice(0, 7);
    for (const id of ['#e-date', '#p-date', '#o-date']) if ($(id).value === addDays(t, -1)) $(id).value = t;
  }
}

export function render() {
  refreshClock();
  const [y, m] = clock.month.split('-');
  $('#mlabel').innerHTML =
    `${MONTHS[+m - 1]} <span class="yl">${y}</span><span class="ys">’${y.slice(2)}</span>`;
  const M = viewedMonthStats();
  $('#k-net').textContent = moneyWhole(M.n);
  $('#k-sp').textContent = moneyWhole(M.sp);
  const lf = M.n - M.sp,
    kl = $('#k-left');
  kl.textContent = (lf < 0 ? '−' : '') + moneyWhole(Math.abs(lf));
  kl.className = 'num' + (lf < 0 ? ' neg' : '');
  $('#k-rate').textContent = M.n ? Math.round(((M.by.savings + M.by.invest) / M.n) * 100) + '%' : '—';
  drawAccounts();
  drawMoneyFlow();
  drawPlan(M);
  drawTrends();
  drawExpenses();
  drawPaychecks(M);
  drawIous();
  drawRepeating();
  drawPaydayCard();
  drawInvestments();
  drawOverview(M);
  drawChecklist();
  const sb = records.cfg.find((x) => x.id === 'setup');
  $('#me-bk').textContent =
    `One encrypted file with everything in it. ${sb && sb.backup ? `Last backup: ${shortDate(sb.backup)}, ${sb.backup.slice(0, 4)}.` : 'You have not made one yet.'}`;
  if (session.key && !repeating.busy && isLoaded()) setTimeout(logRepeating, 0);
  if (session.key && isLoaded() && records.hold.length)
    setTimeout(() => {
      saveDailySnapshot();
      refreshPrices();
    }, 0);
}
