/* The year in review: slides to tap through, made on the device from what was logged. Around New Year Overview offers
   it; My account always has it. A slide is left out when there is nothing to say on it. */
import { MONTHS, monthName, shortDate, WEEKDAYS } from '../lib/dates.ts';
import { $, $$, $button, $dialog, closest, esc, setHtml } from '../lib/dom.ts';
import { money, moneyWhole, plural } from '../lib/format.ts';
import { BUCKETS } from '../model/buckets.ts';
import { categoryColor } from '../model/subcategories.ts';
import type { YearReviewSeen } from '../model/types.ts';
import { reviewableYears, reviewYear, yearToOffer } from '../model/year.ts';
import type { YearReview } from '../model/year.ts';
import { isLoaded, records, saveRecord } from '../state/records.ts';
import { session } from '../state/session.ts';
import { onLockScreen } from './lockScreen.ts';
import { toast } from './toast.ts';

const SEEN_ID = 'year';
const seen = () => (records.cfg.find((c) => c.id === SEEN_ID) as YearReviewSeen | undefined)?.seen ?? '';
const saveSeen = (year: string) => saveRecord('cfg', { id: SEEN_ID, seen: year });
const HIDDEN = '$•••';
/** An amount with more characters than this needs smaller type on a phone. */
const LONG_AMOUNT = 7;
const LONG_NAME = 22;
/** A tap this far to the left goes back. */
const BACK_SHARE = 0.3;

type Tone = 'orange' | 'green' | 'bone' | 'dark' | 'blue' | 'yellow' | 'purple';
interface Slide {
  tone: Tone;
  html: string;
}

let review: YearReview | null = null;
let slides: Slide[] = [];
let current = 0;
let isHidden = false;

const amount = (n: number) => (isHidden ? HIDDEN : money(n));
const about = (n: number) => (isHidden ? HIDDEN : moneyWhole(n));
function percentOf(part: number, whole: number) {
  const percent = Math.round((part / whole) * 100);
  return percent || !part ? `${percent}%` : 'under 1%';
}
const nameHtml = (name: string) =>
  `<span class="yn${name.length > LONG_NAME ? ' small' : ''}">${esc(name)}</span>`;
const change = (n: number) => `${n < 0 ? '−' : '+'}${about(Math.abs(n))}`;

const slide = (tone: Tone, title: string, big: string, ...lines: (string | false)[]): Slide => ({
  tone,
  html: `<h2 id="yr-t">${title}</h2><p class="num yb${big.length > LONG_AMOUNT ? ' long' : ''}">${big}</p>${lines
    .filter(Boolean)
    .map((line) => (/^<(svg|ol)/.test(String(line)) ? line : `<p>${line}</p>`))
    .join('')}`,
});
const row = (name: string, value: string) => `<div><dt>${name}</dt><dd class="num">${value}</dd></div>`;

function monthBars({ months, top }: YearReview['spent']) {
  if (months.length < 2 || !top) {
    return '';
  }
  const [step, height] = [30, 100];
  const bars = months.map(({ month, amount: spent }, i) => {
    const tall = Math.max(2, (Math.max(0, spent) / top.amount) * height);
    const isTop = month === top.month;
    return `<rect x="${i * step + 3}" y="${height - tall}" width="${step - 6}" height="${tall}" rx="3"${isTop ? '' : ' opacity=".35"'}/><text x="${i * step + step / 2}" y="${height + 15}">${monthName(month)}</text>`;
  });
  return `<svg class="ym" viewBox="0 0 ${months.length * step} ${height + 20}" preserveAspectRatio="xMinYMid" aria-hidden="true">${bars.join('')}</svg>`;
}

function worthLine(points: number[]) {
  if (points.length < 3) {
    return '';
  }
  const [width, height, edge] = [360, 110, 6];
  const low = Math.min(...points);
  const range = Math.max(...points) - low || 1;
  const at = points.map((value, i) => [
    edge + (i / (points.length - 1)) * (width - 2 * edge),
    height - edge - ((value - low) / range) * (height - 2 * edge),
  ]);
  const [x, y] = at.at(-1)!;
  return `<svg class="yl" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMinYMid" aria-hidden="true"><polyline points="${at.map((p) => p.join()).join(' ')}"/><circle cx="${x}" cy="${y}" r="5"/></svg>`;
}

function categoryRows({ categories, spent }: YearReview) {
  const [first] = categories;
  const rows = categories.map(({ name, amount: part }) => {
    const color = BUCKETS.find((b) => b.name === name)?.color ?? categoryColor(name);
    return `<li><span>${esc(name)} <small>${percentOf(part, spent.total)}</small></span><span class="num">${amount(part)}</span><svg viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect width="${(part / first!.amount) * 100}" height="4" fill="${color}"/></svg></li>`;
  });
  return `<ol>${rows.join('')}</ol>`;
}

function slidesOf(r: YearReview): Slide[] {
  const { earned, spent, categories, shop, biggest, quiet, saved, netWorth, stocks } = r;
  const [topCategory] = categories;
  const grew = Math.round(netWorth.end - netWorth.start);
  const biggestText =
    biggest &&
    `Biggest single purchase: <b>${esc(biggest.name)}</b>, ${amount(biggest.amount)} on ${shortDate(biggest.date)}.`;
  const list: (Slide | false | null)[] = [
    slide(
      'orange',
      'Your year in review',
      r.year,
      `You logged ${r.entries} ${plural(r.entries, 'thing')} since ${shortDate(r.since)}. Here is what they add up to${r.isOver ? '' : ' so far'}.`,
    ),
    earned.total > 0 &&
      slide(
        'green',
        'You brought in',
        about(earned.total),
        earned.paychecks > 0 &&
          `That is after taxes, from ${earned.paychecks} ${plural(earned.paychecks, 'paycheck')}${earned.other > 0 ? ` and ${about(earned.other)} in other money` : ''}.`,
        earned.tax > 0 && `Another ${about(earned.tax)} went to taxes before it reached you.`,
      ),
    spent.total > 0 &&
      slide(
        'bone',
        'You spent',
        about(spent.total),
        `About <b>${about(spent.perDay)} a day</b> on needs and wants, bills included.`,
        monthBars(spent),
        spent.months.length > 1 &&
          !!spent.top &&
          `${MONTH_NAMES[MONTHS.indexOf(monthName(spent.top.month))]} was the biggest month, at ${about(spent.top.amount)}.`,
      ),
    !!topCategory &&
      spent.total > 0 &&
      slide('dark', 'Most of it went to', nameHtml(topCategory.name), categoryRows(r)),
    shop
      ? slide(
          'blue',
          'Your most visited spot',
          nameHtml(shop.name),
          `<b>${shop.visits} purchases</b>, ${amount(shop.amount)} in all.`,
          biggestText ?? false,
        )
      : biggest &&
        slide(
          'blue',
          'Your biggest purchase',
          nameHtml(biggest.name),
          `${amount(biggest.amount)} on ${shortDate(biggest.date)}.`,
        ),
    !!quiet &&
      quiet.days > 0 &&
      slide(
        'yellow',
        'Days you bought nothing',
        String(quiet.days),
        quiet.longest > 1 && `The longest run was <b>${quiet.longest} days in a row</b>, not counting bills.`,
        quiet.weekday !== null && `You buy things most often on ${WEEKDAYS[quiet.weekday]}s.`,
      ),
    saved > 0 &&
      slide(
        'green',
        'You put away',
        about(saved),
        earned.total > 0 &&
          `That is <b>${percentOf(saved, earned.total)}</b> of what you brought in, moved to savings and investments.`,
      ),
    records.acct.length > 0 &&
      slide(
        'dark',
        `Your net worth ${grew > 0 ? 'went up' : grew < 0 ? 'went down' : 'stayed the same'}`,
        grew ? about(Math.abs(grew)) : about(netWorth.end),
        !!grew && `From ${about(netWorth.start)} to <b>${about(netWorth.end)}</b>.`,
        worthLine(netWorth.points),
      ),
    !!stocks &&
      slide(
        'purple',
        `Your shares are ${stocks.gain < 0 ? 'down' : 'up'}`,
        percentOf(Math.abs(stocks.gain), stocks.paid),
        `${change(stocks.gain)} since you bought them, as of today.`,
        stocks.best.gain > 0 &&
          `Best of all: <b>${esc(stocks.best.symbol)}</b>, up ${percentOf(stocks.best.gain, stocks.best.paid)}.`,
      ),
  ];
  const facts = [
    earned.total > 0 && row('Brought in', about(earned.total)),
    spent.total > 0 && row('Spent', about(spent.total)),
    saved > 0 && row('Put away', about(saved)),
    records.acct.length > 0 && row('Net worth', change(grew)),
    !!topCategory && row('Top category', esc(topCategory.name)),
    !!shop && row('Top spot', esc(shop.name)),
    !!quiet && row('Days without buying', String(quiet.days)),
  ];
  return [
    ...list.filter((s) => !!s),
    {
      tone: 'orange',
      html: `<h2 id="yr-t">${r.year} in short</h2><dl>${facts.filter(Boolean).join('')}</dl>`,
    },
  ];
}
const MONTH_NAMES = [
  ...['January', 'February', 'March', 'April', 'May', 'June', 'July'],
  ...['August', 'September', 'October', 'November', 'December'],
];

function draw() {
  const { tone, html } = slides[current]!;
  $('#yr').dataset.tone = tone;
  setHtml($('#yr-l'), html);
  setHtml($('#yr-p'), slides.map((_, i) => `<i${i <= current ? ' class="on"' : ''}></i>`).join(''));
  $('#yr-n').textContent = `${current + 1} of ${slides.length}`;
  $('#yr-b').hidden = current === 0;
  $('#yr-go').textContent = current === slides.length - 1 ? 'Done' : 'Next';
  const hide = $button('#yr-h');
  hide.textContent = isHidden ? 'Show amounts' : 'Hide amounts';
  $('#yr-l').scrollTop = 0;
}

function open(year: string) {
  review = reviewYear(year);
  if (!review) {
    return;
  }
  slides = slidesOf(review);
  current = 0;
  draw();
  $dialog('#yr').showModal();
  $('#yr-go').focus();
}
function move(step: number) {
  current = Math.max(0, Math.min(slides.length - 1, current + step));
  draw();
}
function finish() {
  const { year } = review!;
  $dialog('#yr').close();
  if (seen() < year) {
    void saveSeen(year);
  }
}

export function drawYearReview() {
  const isOpen = !!session.key && isLoaded();
  const offered = isOpen ? yearToOffer() : null;
  const isOffered = !!offered && seen() < offered;
  $('#yrc').hidden = !isOffered;
  $('#yrc-t').textContent = isOffered ? `Your ${offered} in review` : '';
  $('#yrc-go').dataset.year = isOffered ? offered : '';
  const years = isOpen ? reviewableYears() : [];
  setHtml(
    $('#me-yr'),
    years.map((year) => `<button type="button" data-year="${year}">${year}</button>`).join(''),
  );
  $('#me-yrn').textContent = years.length
    ? 'What your year added up to. Made on this device, only for you.'
    : 'Shows up once you have logged something.';
}
function clear() {
  review = null;
  slides = [];
  isHidden = false;
  for (const area of $$('#yr-l,#yr-p,#me-yr')) {
    setHtml(area, '');
  }
  $('#yrc-t').textContent = $('#yr-n').textContent = '';
}

export function initYearReview() {
  document.addEventListener('click', (event) => {
    const year = closest(event, '[data-year]')?.dataset.year;
    if (year) {
      open(year);
    }
  });
  $('#yr-go').addEventListener('click', () => (current === slides.length - 1 ? finish() : move(1)));
  $('#yr-b').addEventListener('click', () => {
    move(-1);
    // the button may just have gone away
    $('#yr-go').focus();
  });
  $('#yr-x').addEventListener('click', () => $dialog('#yr').close());
  $('#yr-h').addEventListener('click', () => {
    isHidden = !isHidden;
    slides = slidesOf(review!);
    draw();
  });
  $('#yr-l').addEventListener('click', ({ clientX }) => {
    const isBack = clientX < innerWidth * BACK_SHARE;
    // the last slide stays until it is closed on purpose
    if (isBack || current < slides.length - 1) {
      move(isBack ? -1 : 1);
    }
  });
  $('#yr').addEventListener('keydown', ({ key }) => {
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      move(key === 'ArrowLeft' ? -1 : 1);
    }
  });
  $('#yr').addEventListener('close', () => {
    slides = [];
    setHtml($('#yr-l'), '');
  });
  $('#yrc-x').addEventListener('click', () => {
    const before = seen();
    void saveSeen($('#yrc-go').dataset.year!);
    toast('You can still find it in My account', () => saveSeen(before));
  });
  onLockScreen(clear);
}
