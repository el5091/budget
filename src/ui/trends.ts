import { monthName } from '../lib/dates.ts';
import { $, $$, pressOnly } from '../lib/dom.ts';
import { moneyWhole } from '../lib/format.ts';
import { sumBy } from '../lib/numbers.ts';
import { trend } from '../model/balances.ts';
import type { MonthStats, TrendPoint } from '../model/balances.ts';
import { BUCKETS } from '../model/buckets.ts';
import { chartRange } from '../state/screen.ts';
import { chartScale, clearChart, drawLineChart, openChart } from './chart.ts';

const NET_WORTH = '#tr-nw';
const SPENDING = '#tr-sp';
const SIZE = { height: 240, left: 52 };

/** Everything put into savings and investments. */
export const setAside = (stats: MonthStats) =>
  sumBy(BUCKETS, (b) => (b.accountType ? stats.byBucket[b.key] : 0));

export function drawTrends() {
  const months = trend(chartRange.trends);
  const first = months[0];
  const last = months.at(-1);
  if (!first || !last) {
    $('#tr-h').textContent = 'Trends';
    $('#tr-sub').textContent = 'Trends fill in as you log paychecks and expenses across months.';
    clearChart(NET_WORTH);
    clearChart(SPENDING);
    return;
  }
  const change = last.netWorth - first.netWorth;
  $('#tr-h').textContent =
    months.length < 2
      ? 'Trends'
      : Math.abs(change) < 0.5
        ? `Net worth unchanged since ${monthName(first.month)}`
        : `Net worth ${change > 0 ? 'up' : 'down'} ${moneyWhole(Math.abs(change))} since ${monthName(first.month)}`;
  $('#tr-sub').textContent = averages(months);
  drawNetWorth(NET_WORTH, months, last);
  drawSpending(months);
}

function averages(months: TrendPoint[]) {
  const paidMonths = months.filter((m) => m.net);
  if (!paidMonths.length) {
    return 'Log paychecks to see averages.';
  }
  const income = sumBy(paidMonths, (m) => m.net);
  const saved = Math.round((sumBy(months, setAside) / Math.max(1, income)) * 100);
  return `Average month: ${moneyWhole(income / paidMonths.length)} take-home · ${moneyWhole(sumBy(months, (m) => m.spent) / months.length)} spent · ${saved}% saved or invested.`;
}

/** With many months, every other name, but always the last. */
const labelFor = (months: TrendPoint[], i: number) =>
  months.length > 8 && i % 2 && i !== months.length - 1 ? '' : monthName(months[i]!.month);

export function drawNetWorth(selector: string, months: TrendPoint[], last: TrendPoint) {
  const values = months.map((m) => m.netWorth);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const margin = (high - low) * 0.15 || Math.abs(high) * 0.1 || 100;
  const points = months.map((m, i) => ({
    at: months.length < 2 ? 0.5 : i / (months.length - 1),
    value: m.netWorth,
    label: labelFor(months, i),
  }));
  drawLineChart(selector, points, {
    ...SIZE,
    scale: chartScale(low - margin, high + margin),
    lastValue: moneyWhole(last.netWorth),
  });
}

function drawSpending(months: TrendPoint[]) {
  const chart = openChart(SPENDING, SIZE);
  const scale = chartScale(
    0,
    Math.max(
      1,
      ...months.map((m) =>
        Math.max(
          sumBy(BUCKETS, (b) => Math.max(0, m.byBucket[b.key])),
          m.net,
        ),
      ),
    ) * 1.05,
  );
  const step = (chart.width - SIZE.left) / months.length;
  const barWidth = Math.min(40, step * 0.6);
  const bars = months.map((m, i) => {
    const x = SIZE.left + step * i + step / 2;
    let top = chart.baseline;
    const blocks = BUCKETS.filter((b) => m.byBucket[b.key] > 0).map((b) => {
      const amount = m.byBucket[b.key];
      const height = (amount / scale.high) * chart.plotHeight;
      top -= height;
      return `<rect x="${x - barWidth / 2}" y="${top}" width="${barWidth}" height="${Math.max(1, height - 1)}" fill="${b.color}" data-tip="${monthName(m.month)} ${b.name}: ${moneyWhole(amount)}"/>`;
    });
    const income = m.net
      ? `<circle cx="${x}" cy="${chart.y(m.net, scale)}" r="5" fill="var(--bg)" stroke="var(--net)" stroke-width="2.5" data-tip="Take-home ${moneyWhole(m.net)}"/>`
      : '';
    return blocks.join('') + income + chart.label(x, labelFor(months, i));
  });
  chart.draw(scale, bars.join(''));
}

export function initTrends() {
  const buttons = $$('.rng button[data-r]');
  for (const button of buttons) {
    button.addEventListener('click', () => {
      chartRange.trends = Number(button.dataset.r);
      pressOnly(buttons, button);
      drawTrends();
    });
  }
}
