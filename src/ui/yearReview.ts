/* The year in review: slides to tap through, made on the device from what was logged. Around New Year Overview offers
   it; My account always has it. A slide is left out when there is nothing to say on it. */
import { MONTHS, monthName, shortDate, WEEKDAYS } from '../lib/dates.ts';
import { $, $$, $button, $dialog, closest, esc, setHtml } from '../lib/dom.ts';
import { money, moneyWhole, plural } from '../lib/format.ts';
import { BUCKETS } from '../model/buckets.ts';
import { categoryColor } from '../model/subcategories.ts';
import type { YearReviewSeen } from '../model/types.ts';
import { moneyType, reviewableYears, reviewYear, yearToOffer } from '../model/year.ts';
import type { MoneyType, YearReview } from '../model/year.ts';
import { isLoaded, records, saveRecord } from '../state/records.ts';
import { session } from '../state/session.ts';
import { onLockScreen } from './lockScreen.ts';
import { toast } from './toast.ts';
import {
  badgeArt,
  bubblesArt,
  calendarArt,
  coinsArt,
  coinValue,
  confettiArt,
  dotsArt,
  dotsLegend,
  jarArt,
  mountainArt,
  receiptArt,
  skylineArt,
  stocksArt,
} from './yearArt.ts';

const SEEN_ID = 'year';
const seen = () => (records.cfg.find((c) => c.id === SEEN_ID) as YearReviewSeen | undefined)?.seen ?? '';
const saveSeen = (year: string) => saveRecord('cfg', { id: SEEN_ID, seen: year });
const HIDDEN = '$•••';
/** An amount with more characters than this needs smaller type on a phone. */
const LONG_AMOUNT = 7;
const LONG_NAME = 22;
/** A tap this far to the left goes back. */
const BACK_SHARE = 0.3;

type Tone = 'rust' | 'forest' | 'umber' | 'navy' | 'plum' | 'wine';
interface Slide {
  tone: Tone;
  html: string;
}

let review: YearReview | null = null;
let slides: Slide[] = [];
let current = 0;
let isHidden = false;
/** The category picked on the guessing slide. */
let guess = '';

const amount = (n: number) => (isHidden ? HIDDEN : money(n));
const about = (n: number) => (isHidden ? HIDDEN : moneyWhole(n));
function percentOf(part: number, whole: number) {
  const percent = Math.round((part / whole) * 100);
  return percent || !part ? `${percent}%` : 'under 1%';
}
const nameHtml = (name: string) =>
  `<span class="yn${name.length > LONG_NAME ? ' small' : ''}">${esc(name)}</span>`;
const change = (n: number) => `${n < 0 ? '−' : '+'}${about(Math.abs(n))}`;

type Line = string | false | null;
const lines = (list: Line[]) =>
  list
    .filter(Boolean)
    .map((line) => `<p>${line}</p>`)
    .join('');
/** Words first, with a picture under or beside them. */
const withArt = (words: string, art: string) => `<div class="yx">${words}</div><div class="ya">${art}</div>`;
const heading = (title: string, big: string) =>
  `<h2 id="yr-t">${title}</h2><p class="num yb${big.length > LONG_AMOUNT ? ' long' : ''}"><span>${big}</span></p>`;
const slide = (tone: Tone, title: string, big: string, art: string, ...text: Line[]): Slide => ({
  tone,
  html: withArt(heading(title, big) + lines(text), art),
});
const row = (name: string, value: string) => `<div><dt>${name}</dt><dd class="num">${value}</dd></div>`;
const colorOf = (name: string) => BUCKETS.find((b) => b.name === name)?.color ?? categoryColor(name);

const FEWEST_TO_GUESS = 3;
/** The top three, in an order that gives nothing away. */
function guessSlide({ categories }: YearReview): Slide {
  const choices = categories
    .slice(0, FEWEST_TO_GUESS)
    .map((c) => c.name)
    .sort((a, b) => a.localeCompare(b));
  const buttons = choices.map(
    (name) =>
      `<button type="button" data-guess="${esc(name)}"><i style="background:${colorOf(name)}"></i>${esc(name)}</button>`,
  );
  return {
    tone: 'plum',
    html: `<div class="yx"><h2 id="yr-t">Take a guess</h2><p class="num yn">What took the most of your money?</p><div class="yg">${buttons.join('')}</div></div>`,
  };
}
function categorySlide({ categories, spent }: YearReview): Slide {
  const [top] = categories;
  const rows = categories.map(
    ({ name, amount: part }) =>
      `<li><i style="background:${colorOf(name)}"></i><span>${esc(name)} <small>${percentOf(part, spent.total)}</small></span><span class="num">${amount(part)}</span></li>`,
  );
  const title = !guess
    ? 'Most of it went to'
    : guess === top!.name
      ? 'You got it. Most went to'
      : 'Close! Most went to';
  const parts = categories.map(({ name, amount: part }) => ({
    amount: part,
    color: colorOf(name),
    percent: percentOf(part, spent.total),
  }));
  return {
    tone: 'plum',
    html: withArt(`${heading(title, nameHtml(top!.name))}<ol>${rows.join('')}</ol>`, bubblesArt(parts)),
  };
}

const TYPES: Record<MoneyType, { name: string; why: (r: YearReview) => string }> = {
  saver: {
    name: 'The Saver',
    why: (r) => `You put away ${percentOf(r.saved, r.earned.total)} of what you brought in.`,
  },
  regular: {
    name: 'The Regular',
    why: (r) => `You went back to ${esc(r.shop!.name)} ${r.shop!.visits} times. They should know your order.`,
  },
  quiet: {
    name: 'The Quiet Spender',
    why: (r) => `You bought nothing on ${percentOf(r.quiet!.days, r.quiet!.of)} of your days.`,
  },
  bigBuy: {
    name: 'The Big Buyer',
    why: (r) => `One purchase, ${esc(r.biggest!.name)}, was ${r.biggest!.percent}% of everything you bought.`,
  },
  allRounder: {
    name: 'The All-Rounder',
    why: () => 'No single shop, habit or big purchase ran your year.',
  },
};

function slidesOf(r: YearReview): Slide[] {
  const { earned, spent, categories, shop, biggest, quiet, saved, netWorth, stocks } = r;
  const [topCategory] = categories;
  const grew = Math.round(netWorth.end - netWorth.start);
  const biggestText =
    biggest &&
    `Biggest single purchase: <b>${esc(biggest.name)}</b>, ${amount(biggest.amount)} on ${shortDate(biggest.date)}.`;
  const best = stocks?.list[0];
  const type = moneyType(r);
  const list: (Slide | false | null | undefined)[] = [
    slide(
      'rust',
      r.isOver ? 'Your year in review' : 'Your year so far',
      r.year,
      dotsArt(r.log),
      `You logged <b>${r.entries} ${plural(r.entries, 'thing')}</b> since ${shortDate(r.since)}. Each dot is one, bigger for bigger amounts.`,
      dotsLegend(r.log),
    ),
    earned.total > 0 &&
      slide(
        'forest',
        'You brought in',
        about(earned.total),
        coinsArt(earned.months),
        earned.paychecks > 0 &&
          `That is after taxes, from ${earned.paychecks} ${plural(earned.paychecks, 'paycheck')}${earned.other > 0 ? ` and ${about(earned.other)} in other money` : ''}.`,
        earned.tax > 0 && `Another ${about(earned.tax)} went to taxes before it reached you.`,
        !isHidden && `<small>One coin is about ${moneyWhole(coinValue(earned.months))}.</small>`,
      ),
    spent.total > 0 &&
      slide(
        'umber',
        'You spent',
        about(spent.total),
        spent.months.length > 1 && spent.top ? skylineArt(spent, about(spent.top.amount)) : '',
        `About <b>${about(spent.perDay)} a day</b> on needs and wants, bills included.`,
        spent.months.length > 1 &&
          !!spent.top &&
          `${MONTH_NAMES[MONTHS.indexOf(monthName(spent.top.month))]} was the biggest month.`,
      ),
    categories.length >= FEWEST_TO_GUESS && guessSlide(r),
    !!topCategory && spent.total > 0 && categorySlide(r),
    shop
      ? slide(
          'navy',
          'Your most visited spot',
          nameHtml(shop.name),
          receiptArt(shop, amount),
          `<b>${shop.visits} purchases</b>, ${amount(shop.amount)} in all.`,
          biggestText,
        )
      : biggest &&
        slide(
          'navy',
          'Your biggest purchase',
          nameHtml(biggest.name),
          '',
          `${amount(biggest.amount)} on ${shortDate(biggest.date)}.`,
        ),
    !!quiet &&
      quiet.days > 0 &&
      slide(
        'wine',
        'Days you bought nothing',
        String(quiet.days),
        calendarArt(quiet, r.since, r.to),
        quiet.longest > 1 &&
          `The longest run was <b class="hot">${quiet.longest} days in a row</b>, not counting bills.`,
        quiet.weekday !== null && `You buy things most often on ${WEEKDAYS[quiet.weekday]}s.`,
      ),
    saved > 0 &&
      slide(
        'forest',
        'You put away',
        about(saved),
        earned.total > 0 ? jarArt((saved / earned.total) * 100) : '',
        earned.total > 0 &&
          `That is <b>${percentOf(saved, earned.total)}</b> of what you brought in, moved to savings and investments.`,
      ),
    records.acct.length > 0 &&
      slide(
        'navy',
        `Your net worth ${grew > 0 ? 'went up' : grew < 0 ? 'went down' : 'stayed the same'}`,
        grew ? about(Math.abs(grew)) : about(netWorth.end),
        mountainArt(netWorth.points, about(netWorth.start), about(netWorth.end)),
        !!grew && `From ${about(netWorth.start)} to <b>${about(netWorth.end)}</b>.`,
      ),
    !!stocks &&
      slide(
        'plum',
        `Your shares are ${stocks.gain < 0 ? 'down' : 'up'}`,
        percentOf(Math.abs(stocks.gain), stocks.paid),
        stocksArt(stocks.list, percentOf),
        `${change(stocks.gain)} since you bought them, as of today.`,
        !!best &&
          best.gain > 0 &&
          `Best of all: <b>${esc(best.symbol)}</b>, up ${percentOf(best.gain, best.paid)}.`,
      ),
    slide('wine', 'Your money type', nameHtml(TYPES[type].name), badgeArt(type), TYPES[type].why(r)),
  ];
  const facts = [
    row('Money type', TYPES[type].name),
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
      tone: 'rust',
      html: `${confettiArt()}<div class="yx yc"><h2 id="yr-t">${r.year} in short</h2><dl>${facts.filter(Boolean).join('')}</dl></div>`,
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
  guess = '';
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
  $('#yr-l').addEventListener('click', (event) => {
    const picked = closest(event, '[data-guess]')?.dataset.guess;
    if (picked) {
      guess = picked;
      slides = slidesOf(review!);
      move(1);
      $('#yr-go').focus();
      return;
    }
    const { clientX } = event;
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
