/* Overview: the month in numbers, buckets at a glance, and the latest entries. */
import { monthName, monthOf, yearOf } from '../lib/dates.ts';
import { $, setHtml } from '../lib/dom.ts';
import { money, moneyWhole, spentMoney } from '../lib/format.ts';
import { isRefund } from '../model/balances.ts';
import { othersShare, ownShare } from '../model/sharedCosts.ts';
import type { MonthStats } from '../model/balances.ts';
import { BUCKETS, barPercent, categoryInfo, chip } from '../model/buckets.ts';
import { isExtra, nameOfPay } from '../model/moneyIn.ts';
import { monthPlan } from '../model/plans.ts';
import { newestFirst } from '../model/order.ts';
import { subcategoryName } from '../model/subcategories.ts';
import { getTargets } from '../model/targets.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { recentRow } from './activity.ts';
import type { RecentEntry } from './activity.ts';
import { refTo } from './entryRow.ts';
import { setAside } from './trends.ts';

const RECENT = 6;

export function drawMonthSummary(stats: MonthStats) {
  const year = yearOf(clock.month);
  $('#mlabel').innerHTML =
    `${monthName(clock.month)} <span class="yl">${year}</span><span class="ys">’${year.slice(2)}</span>`;
  const left = stats.net - stats.spent;
  $('#k-net').textContent = moneyWhole(stats.net);
  $('#k-sp').textContent = moneyWhole(stats.spent);
  $('#k-left').textContent = moneyWhole(left);
  $('#k-left').className = `num${left < 0 ? ' neg' : ''}`;
  $('#k-rate').textContent = stats.net ? `${Math.round((setAside(stats) / stats.net) * 100)}%` : '—';
}

export function drawOverview(stats: MonthStats) {
  const { total } = monthPlan(stats.paychecks, getTargets());
  const bars = BUCKETS.map(({ key, name, color, accountType }) => {
    const spent = stats.byBucket[key];
    const target = total[key];
    const isOver = target > 0 && spent > target && !accountType;
    const width = barPercent(spent, target);
    const of = target ? ` <span class="mute">of ${moneyWhole(target)}</span>` : '';
    return `<div class="ob"><div>${chip(color, name)}<span><b class="num${isOver ? ' neg' : ''}">${moneyWhole(spent)}</b>${of}</span></div><div class="trk"><div class="f" style="background:${color};width:${width}%"></div></div></div>`;
  });
  setHtml($('#ov-b'), bars.join(''));

  const month = records.exp.filter((e) => monthOf(e.date) === clock.month);
  const pay = [...stats.paychecks.filter((p) => !isExtra(p)), ...stats.extras];
  const paychecks = pay.map((p): RecentEntry => ({
    id: p.id,
    ref: refTo('pay', p),
    date: p.date,
    name: nameOfPay(p),
    kind: isExtra(p) ? 'Money in' : 'Paycheck',
    amount: `+${money(p.net)}`,
  }));
  const expenses = month.map((e): RecentEntry => ({
    id: e.id,
    ref: refTo('exp', e),
    date: e.date,
    name: e.desc,
    kind: `${isRefund(e) ? 'Refund · ' : ''}${subcategoryName(e) || categoryInfo(e.cat).name}${othersShare(e) ? ` · your share ${money(ownShare(e))}` : ''}`,
    amount: spentMoney(e.amt),
  }));
  const recent = newestFirst([...paychecks, ...expenses]).slice(0, RECENT);
  setHtml($('#ov-r'), recent.map(recentRow).join('') || '<p class="mute">Nothing logged this month.</p>');
}
