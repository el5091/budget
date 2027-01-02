/* Overview: the budget in numbers, buckets at a glance, and the latest entries. */
import { $, setHtml } from '../lib/dom.ts';
import { money, moneyWhole, spentMoney } from '../lib/format.ts';
import { isRefund } from '../model/balances.ts';
import { othersShare, ownShare } from '../model/sharedCosts.ts';
import type { MonthStats } from '../model/balances.ts';
import { BUCKETS, barPercent, categoryInfo, chip } from '../model/buckets.ts';
import { isExtra, nameOfPay } from '../model/moneyIn.ts';
import { periodWord, viewedPeriod, within } from '../model/period.ts';
import { aheadText, wholePlan } from '../model/payAhead.ts';
import { newestFirst } from '../model/order.ts';
import { categoryIcon, subcategoryName } from '../model/subcategories.ts';
import { isAmountTarget, periodTargets } from '../model/targets.ts';
import { records } from '../state/records.ts';
import { recentRow } from './activity.ts';
import type { RecentEntry } from './activity.ts';
import { refTo } from './entryRow.ts';
import { setAside } from './trends.ts';

const RECENT = 6;

/** A number with nothing behind it yet stays away, rather than saying $0. */
function showNumber(part: string, hasSomething: boolean) {
  $(`.hero [data-n=${part}]`).hidden = !hasSomething;
}

export function drawSummary(stats: MonthStats) {
  const { ahead, isKnown, net } = wholePlan(viewedPeriod(), stats);
  const left = net - stats.spent;
  $('#k-net').textContent = moneyWhole(stats.net);
  $('#k-sp').textContent = moneyWhole(stats.spent);
  $('#k-left').textContent = moneyWhole(left);
  $('#k-left').className = `num${left < 0 && isKnown ? ' neg' : ''}`;
  $('#k-left-n').textContent = ahead.length
    ? `with ${aheadText(ahead)}`
    : isKnown
      ? ''
      : 'before your next paycheck';
  $('#k-rate').textContent = stats.net ? `${Math.round((setAside(stats) / stats.net) * 100)}%` : '—';
  showNumber('worth', records.acct.length > 0);
  showNumber('net', stats.net !== 0);
  showNumber('spent', stats.spent !== 0);
  showNumber('left', net !== 0 || !isKnown);
  showNumber('rate', stats.net !== 0);
}

export function drawOverview(stats: MonthStats) {
  const targets = periodTargets();
  const { total, ahead, isKnown } = wholePlan(viewedPeriod(), stats);
  const bars = BUCKETS.map(({ key, name, color, accountType }) => {
    const spent = stats.byBucket[key];
    const target = total[key];
    const isAmount = isAmountTarget(targets, key);
    const isOver = target > 0 && spent > target && !accountType && (isKnown || isAmount);
    const width = barPercent(spent, target);
    const of = target
      ? ` <span class="mute">of ${ahead.length && !isAmount ? 'about ' : ''}${moneyWhole(target)}</span>`
      : '';
    return `<div class="ob"><div>${chip(color, name)}<span><b class="num${isOver ? ' neg' : ''}">${moneyWhole(spent)}</b>${of}</span></div><div class="trk"><div class="f" style="background:${color};width:${width}%"></div></div></div>`;
  });
  setHtml($('#ov-b'), bars.join(''));
  const hasBars = BUCKETS.some(({ key }) => stats.byBucket[key] || total[key]);
  $('#ov-b').toggleAttribute('data-empty', !hasBars);

  const isInside = within(viewedPeriod());
  const pay = [...stats.paychecks.filter((p) => !isExtra(p)), ...stats.extras];
  const paychecks = pay.map((p): RecentEntry => ({
    id: p.id,
    ref: refTo('pay', p),
    date: p.date,
    name: nameOfPay(p),
    kind: isExtra(p) ? 'Money in' : 'Paycheck',
    amount: `+${money(p.net)}`,
  }));
  // in the order they were added, which decides between entries of one day
  const expenses = records.exp
    .filter((e) => isInside(e.date))
    .map((e): RecentEntry => ({
      id: e.id,
      ref: refTo('exp', e),
      date: e.date,
      name: e.desc,
      kind: `${isRefund(e) ? 'Refund · ' : ''}${subcategoryName(e) || categoryInfo(e.cat).name}${othersShare(e) ? ` · your share ${money(ownShare(e))}` : ''}`,
      icon: isRefund(e) ? undefined : categoryIcon(subcategoryName(e)),
      amount: spentMoney(e.amt),
    }));
  const recent = newestFirst([...paychecks, ...expenses]).slice(0, RECENT);
  setHtml(
    $('#ov-r'),
    recent.map(recentRow).join('') || `<p class="mute">Nothing logged this ${periodWord()}.</p>`,
  );
  $('#ov-r').toggleAttribute('data-empty', !records.exp.length && !records.pay.length);
}
