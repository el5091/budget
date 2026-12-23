import { onPriceStatus, priceStatus, refreshPrices } from '../app/prices.ts';
import { DAY_MS, addDays, parseDate, shortDate, toIsoDate } from '../lib/dates.ts';
import { $, $$, $button, esc, pressOnly } from '../lib/dom.ts';
import { changeHtml, formatShares, money, plural } from '../lib/format.ts';
import { groupBy, sumBy } from '../lib/numbers.ts';
import { balanceOf, findAccount } from '../model/balances.ts';
import {
  dailySnapshots,
  holdingValue,
  isListed,
  latestPrices,
  ownedHoldings,
  previousPrice,
  quoteFor,
} from '../model/holdings.ts';
import type { Holding, Quote } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { chartRange } from '../state/screen.ts';
import { session } from '../state/session.ts';
import { chartScale, clearChart, drawLineChart } from './chart.ts';

const CHART = '#iv-c';
const RANGE_NAMES: Record<number, string> = { 7: 'this week', 30: 'this month', 365: 'this year' };
const MAX_DOTS = 31;

/** Which day a price change is about: the market may have been closed today. */
function quoteDay(quote: Quote | null | undefined) {
  const day = quote?.t ? toIsoDate(new Date(quote.t * 1000)) : clock.today;
  return day === clock.today ? 'today' : `on ${shortDate(day)}`;
}
const isPresent = <T>(value: T | null): value is T => value !== null;

export function drawInvestments() {
  const owned = ownedHoldings().filter((h) => h.sh > 0);
  const watched = records.hold.filter((h) => h.watch).sort((a, b) => (a.sym < b.sym ? -1 : 1));
  const hasAny = !!session.key && owned.length + watched.length > 0;
  $('#iv-e').hidden = hasAny;
  $('#iv-b').hidden = !hasAny;
  drawTotals(owned, watched);
  drawPriceStatus(hasAny);
  $('#iv-l').innerHTML = hasAny ? groupsHtml(owned) + watchedHtml(watched) : '';
  drawChart(hasAny && owned.length > 0);
}

function drawTotals(owned: Holding[], watched: Holding[]) {
  const value = sumBy(owned, holdingValue);
  const before = sumBy(owned, (h) => {
    const quote = quoteFor(h.sym);
    return quote ? h.sh * previousPrice(quote) : holdingValue(h);
  });
  const [newest] = [...owned, ...watched]
    .map((h) => quoteFor(h.sym))
    .filter(isPresent)
    .filter((q) => q.t)
    .sort((a, b) => b.t - a.t);
  $('#iv-v').textContent = money(value);
  $('#iv-d').innerHTML = owned.length ? `${changeHtml(value - before, before)} ${quoteDay(newest)}` : '';
}

function drawPriceStatus(hasAny: boolean) {
  const missing = priceStatus.notFound.filter((symbol) =>
    records.hold.some((h) => h.sym === symbol && isListed(h)),
  );
  const notFound = missing.length ? `No price found for ${missing.join(', ')}. Tap it to type one in.` : '';
  $('#iv-m').textContent = [priceStatus.error, notFound].filter(Boolean).join(' ');
  $button('#iv-r').disabled = priceStatus.busy;
  $('#iv-r').textContent = priceStatus.busy ? 'Checking…' : 'Refresh prices';
  const checkedAt = latestPrices()?.at;
  $('#iv-t').textContent =
    hasAny && checkedAt
      ? `Prices checked ${timeText(new Date(checkedAt))}. Only ticker symbols are looked up, never your shares or balances.`
      : '';
}
function timeText(time: Date) {
  const day = toIsoDate(time);
  const clockTime = time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `${day === clock.today ? '' : `${shortDate(day)}, `}${clockTime}`;
}

const groupHtml = (title: string, note: string, rows: string) =>
  `<div class="hg"><div class="hgt"><h3>${title}</h3><p class="mute">${note}</p></div>${rows}</div>`;

function groupsHtml(owned: Holding[]) {
  return groupBy(owned, (h) => h.acct ?? '')
    .map(([accountId, holdings]) => {
      const rows = holdings.sort((a, b) => holdingValue(b) - holdingValue(a)).map(ownedRow);
      const account = findAccount(accountId);
      if (!account) {
        return groupHtml('Not in an account', 'Not counted in net worth', rows.join(''));
      }
      const shares = sumBy(holdings, holdingValue);
      const cash = balanceOf(account) - shares;
      const note = `Shares ${money(shares)} · Cash ${cash < -0.005 ? '−' : ''}${money(Math.abs(cash))}`;
      return groupHtml(esc(account.name), note, rows.join(''));
    })
    .join('');
}
function dayChange(quote: Quote | null, shares = 1) {
  if (!quote) {
    return 'No price yet';
  }
  const before = previousPrice(quote);
  return `${changeHtml(shares * (quote.p - before), shares * before)} ${quoteDay(quote)}`;
}
function ownedRow(h: Holding) {
  const quote = quoteFor(h.sym);
  const value = holdingValue(h);
  const count = `${formatShares(h.sh)} ${plural(h.sh, 'share')}${quote ? ` · ${money(quote.p)}` : ''}`;
  const sinceBought =
    h.cost != null
      ? `${changeHtml(value - h.cost, h.cost)} since you bought`
      : '<span class="mute">Tap to add what you paid</span>';
  return `<div class="hr" data-ed="hold:${esc(h.id)}"><b>${esc(h.sym)}</b> <span class="mute">${count}</span> <span class="num">${money(value)}</span> <span class="hd1">${dayChange(quote, h.sh)}</span> <span class="hd2">${sinceBought}</span></div>`;
}
function watchedHtml(watched: Holding[]) {
  const rows = watched.map((h) => {
    const quote = quoteFor(h.sym);
    return `<div class="hr w"><b>${esc(h.sym)}</b> <span class="num">${quote ? money(quote.p) : '—'}</span> <span class="hd1">${dayChange(quote)}</span> <button class="x" data-del="hold:${esc(h.id)}" aria-label="Stop watching ${esc(h.sym)}">×</button></div>`;
  });
  return rows.length ? groupHtml('Watching', 'Not yours, just followed', rows.join('')) : '';
}

function drawChart(isShown: boolean) {
  const from = addDays(clock.today, -chartRange.investments);
  const days = isShown
    ? dailySnapshots()
        .filter((s) => s.d >= from && s.d <= clock.today)
        .sort((a, b) => (a.d < b.d ? -1 : 1))
    : [];
  const first = days[0];
  const last = days.at(-1);
  $('#iv-cw').hidden = !isShown;
  if (!first || !last || first === last) {
    clearChart(CHART);
    $('#iv-g').innerHTML = isShown
      ? '<span class="mute">Your line starts today and grows each day you open the app.</span>'
      : '';
    return;
  }
  const isPartial = first.d > addDays(from, 1) && chartRange.investments > 7;
  const period = isPartial ? `since ${shortDate(first.d)}` : RANGE_NAMES[chartRange.investments];
  $('#iv-g').innerHTML = `${changeHtml(last.g - first.g, 0)} ${period}`;

  const values = days.map((s) => s.v);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const margin = (high - low) * 0.15 || high * 0.05 || 1;
  const dayNumber = (date: string) => Math.round(parseDate(date).getTime() / DAY_MS);
  const start = dayNumber(first.d);
  const span = dayNumber(last.d) - start;
  const points = days.map((s) => ({
    at: (dayNumber(s.d) - start) / span,
    value: s.v,
    label: s === first || s === last ? shortDate(s.d) : '',
    anchor: s === first ? ('start' as const) : ('end' as const),
    tip: `${shortDate(s.d)} · ${money(s.v)}`,
    noDot: days.length > MAX_DOTS && s !== last,
  }));
  drawLineChart(CHART, points, {
    height: 220,
    left: 58,
    scale: chartScale(Math.max(0, low - margin), high + margin),
  });
}

export function initInvestments() {
  const buttons = $$('#iv-rng button');
  for (const button of buttons) {
    button.addEventListener('click', () => {
      chartRange.investments = Number(button.dataset.iv);
      pressOnly(buttons, button);
      drawInvestments();
    });
  }
  $('#iv-r').addEventListener('click', () => void refreshPrices({ force: true }));
  document.addEventListener('visibilitychange', () => void refreshPrices());
  onPriceStatus(drawInvestments);
}
