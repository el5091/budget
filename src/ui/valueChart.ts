/* A line of prices or values over time, with a line of text that follows the pointer. */
import { $ } from '../lib/dom.ts';
import { MONTHS, monthName, shortDate, yearOf } from '../lib/dates.ts';
import { money } from '../lib/format.ts';
import { thinOut } from '../model/priceHistory.ts';
import type { ValuePoint } from '../model/priceHistory.ts';
import { chartScale, clearChart, drawLineChart, trackChart } from './chart.ts';

const MAX_POINTS = 240;
/** With only a few points, each one is marked. */
const MAX_DOTS = 8;
const LONG_DAYS = 200;

export interface Range {
  days: number;
  name: string;
  /** "+$5 this week" */
  period: string;
}
export const ALL_DAYS = 99_999;
export const RANGES: Range[] = [
  { days: 1, name: '1D', period: 'today' },
  { days: 7, name: '1W', period: 'this week' },
  { days: 30, name: '1M', period: 'this month' },
  { days: 91, name: '3M', period: 'in 3 months' },
  { days: 365, name: '1Y', period: 'this year' },
  { days: ALL_DAYS, name: 'All', period: 'in all' },
];
const LONG_NAMES: Record<string, string> = {
  '1D': 'One day',
  '1W': 'One week',
  '1M': 'One month',
  '3M': 'Three months',
  '1Y': 'One year',
  All: 'Everything',
};
export const rangeButtons = (chosen: number) =>
  RANGES.map(
    ({ days, name }) =>
      `<button data-range="${days}" aria-label="${LONG_NAMES[name]}" aria-pressed="${days === chosen}">${name}</button>`,
  ).join('');

const timeOf = (seconds: number) => new Date(seconds * 1000);
const clockText = (time: Date) => time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
/** What stands under the ends of the line, and what the pointer reads. */
function momentText(at: string | number, isShort: boolean, isDay: boolean) {
  if (typeof at === 'string') {
    return isShort ? `${monthName(at)} ${yearOf(at)}` : `${shortDate(at)}${isShort ? '' : `, ${yearOf(at)}`}`;
  }
  const time = timeOf(at);
  const day = `${MONTHS[time.getMonth()]} ${time.getDate()}`;
  return isDay ? clockText(time) : isShort ? day : `${day}, ${clockText(time)}`;
}

const drawn = new Map<string, { points: ValuePoint[]; isDay: boolean }>();
export function drawValues(selector: string, all: ValuePoint[], color: string, days: number) {
  const points = thinOut(all, MAX_POINTS);
  const isDay = days === 1;
  drawn.set(selector, { points, isDay });
  const values = points.map((p) => p.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const margin = (high - low) * 0.1 || high * 0.02 || 1;
  const isLong = days > LONG_DAYS;
  drawLineChart(
    selector,
    points.map((p, i) => {
      const isLast = i === points.length - 1;
      const isEnd = i === 0 || isLast;
      const at = typeof p.at === 'string' && !isLong ? shortDate(p.at) : momentText(p.at, true, isDay);
      return {
        at: points.length > 1 ? i / (points.length - 1) : 1,
        value: p.value,
        label: isEnd ? at : '',
        anchor: i === 0 ? 'start' : 'end',
        noDot: points.length > MAX_DOTS && !isLast,
      };
    }),
    { height: 260, left: 62, color, scale: chartScale(Math.max(0, low - margin), high + margin) },
  );
}
export function clearValues(selector: string) {
  drawn.delete(selector);
  clearChart(selector);
}
/** The text beside a chart becomes what the pointer is on, and goes back when it leaves. */
export function followValues(selector: string, readout: string) {
  trackChart(selector, (index) => {
    const chart = drawn.get(selector);
    const point = chart?.points[index];
    $(readout).textContent = point
      ? `${momentText(point.at, false, !!chart?.isDay)} · ${money(point.value)}`
      : '';
  });
}

/** A small line without any numbers. */
export function sparkline(values: number[]) {
  if (values.length < 2) {
    return '';
  }
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const points = values.map(
    (v, i) => `${(i / (values.length - 1)) * 80},${22 - ((v - low) / (high - low || 1)) * 20}`,
  );
  const color = values.at(-1)! >= values[0]! ? 'var(--ok)' : 'var(--bad)';
  return `<svg class="spk" viewBox="0 0 80 24" aria-hidden="true"><polyline points="${points.join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}
