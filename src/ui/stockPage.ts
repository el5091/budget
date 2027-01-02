/* The page of one stock: its price over time, what you have of it, facts and headlines. */
import { factsAbout, loadDaily, dailyPrices, newsAbout, recentPrices } from '../app/market.ts';
import { addDays, isIsoDate, shortDate, yearOf } from '../lib/dates.ts';
import { $, closest, esc, setHtml } from '../lib/dom.ts';
import { changeHtml, money, moneyCompact, priceMoney } from '../lib/format.ts';
import { groupBy } from '../lib/numbers.ts';
import { amountHeld, isCrypto, nameOf, shownSymbol } from '../model/assets.ts';
import { findAccount } from '../model/balances.ts';
import { holdingValue, ownedHoldings, previousPrice, quoteFor } from '../model/holdings.ts';
import { longTermFrom, lotsOf, setLotDay, undatedShares } from '../model/lots.ts';
import type { PricePoint } from '../model/priceHistory.ts';
import { dividendTotal } from '../model/dividends.ts';
import { BIG_MOVE, stockFacts } from '../model/stockFacts.ts';
import type { Holding, IsoDate, StockFacts } from '../model/types.ts';
import { listIdOf, watchlists } from '../model/watchlists.ts';
import { clock } from '../state/clock.ts';
import { records, saveRecord } from '../state/records.ts';
import { chartRange, openStock } from '../state/screen.ts';
import { session } from '../state/session.ts';
import { openForStock } from './addStock.ts';
import { dividendsHtml } from './dividends.ts';
import { onLockScreen } from './lockScreen.ts';
import { newsHtml } from './news.ts';
import { dayChange, factsHtml } from './stockBits.ts';
import { toast } from './toast.ts';
import { ALL_DAYS, RANGES, clearValues, drawValues, followValues, rangeButtons } from './valueChart.ts';

const CHART = '#st-c';
const HEADLINES = 8;

const heldOf = (symbol: string) => ownedHoldings().filter((h) => h.sym === symbol && h.sh > 0);

export function drawStock() {
  const { symbol } = openStock;
  const isShown = !!session.key && !!symbol && !$('[data-v=stock]').hidden;
  $('#st').hidden = !isShown;
  if (!isShown) {
    for (const part of ['#st-h', '#st-g', '#st-m', '#st-own', '#st-k', '#st-f', '#st-n', '#st-why']) {
      setHtml($(part), '');
    }
    $('#st-r').textContent = '';
    clearValues(CHART);
    return;
  }
  const held = heldOf(symbol);
  const answer = isCrypto(symbol) ? null : factsAbout(symbol);
  const facts = answer && 'value' in answer ? answer.value : {};
  drawHeading(symbol);
  drawChart(symbol);
  setHtml($('#st-own'), ownHtml(symbol, held));
  setHtml($('#st-k'), keyFactsHtml(symbol, facts));
  const lines = stockFacts(symbol, held, facts);
  $('#st-fw').hidden = !lines.length;
  setHtml($('#st-f'), factsHtml(lines));
  setHtml($('#st-n'), newsHtml(newsAbout(symbol), HEADLINES, true));
}

function drawHeading(symbol: string) {
  const quote = quoteFor(symbol);
  const known = records.hold.find((h) => h.sym === symbol) ?? { sym: symbol };
  const lists = records.hold.filter((h) => h.watch && h.sym === symbol).map(listIdOf);
  const names = watchlists()
    .filter((list) => lists.includes(list.id))
    .map((list) => list.name);
  const name = nameOf(known);
  setHtml(
    $('#st-h'),
    `<h2>${esc(shownSymbol(symbol))}</h2>${name ? `<p>${esc(name)}</p>` : ''}<p class="num">${quote ? priceMoney(quote.p) : '—'}</p><p>${dayChange(quote)}</p>${names.length ? `<p class="mute">On ${esc(names.join(', '))}</p>` : ''}`,
  );
  const move = quote ? quote.p / previousPrice(quote) - 1 : 0;
  const isBig = Math.abs(move) >= BIG_MOVE;
  setHtml(
    $('#st-why'),
    isBig
      ? `${esc(shownSymbol(symbol))} moved ${Math.abs(move * 100).toFixed(1)}%. The headlines below may have to do with it, but nobody can say for certain why a price moves.`
      : '',
  );
  $('#st-why').hidden = !isBig;
}

/** The prices for the chosen range, or why there are none. */
function pricesFor(symbol: string, days: number): { points: PricePoint[]; problem: string } {
  if (days <= 7) {
    const answer = recentPrices(symbol, days === 1 ? 'day' : 'week');
    if (!answer) {
      return { points: [], problem: 'Loading prices…' };
    }
    return 'problem' in answer
      ? { points: [], problem: answer.problem }
      : { points: days === 1 && !isCrypto(symbol) ? lastSession(answer.value) : answer.value, problem: '' };
  }
  const answer = loadDaily(symbol);
  const from = addDays(clock.today, -days);
  const points = dailyPrices(symbol).filter(([day]) => days === ALL_DAYS || day >= from);
  const problem = points.length
    ? ''
    : !answer
      ? 'Loading prices…'
      : 'problem' in answer
        ? answer.problem
        : '';
  return { points, problem };
}
/** The end of the day before does not belong to today's line. US trading never crosses midnight UTC. */
function lastSession(points: PricePoint[]) {
  const dayOf = ([at]: PricePoint) => Math.floor(Number(at) / 86_400);
  const last = points.at(-1);
  return last ? points.filter((p) => dayOf(p) === dayOf(last)) : points;
}
function drawChart(symbol: string) {
  const { stock: days } = chartRange;
  setHtml($('#st-rng'), rangeButtons(days));
  const { points, problem } = pricesFor(symbol, days);
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || points.length < 2) {
    clearValues(CHART);
    setHtml($('#st-g'), '');
    setHtml($('#st-m'), esc(problem || 'There are no past prices for this one.'));
    return;
  }
  const range = RANGES.find((r) => r.days === days)!;
  const quote = quoteFor(symbol);
  // the day starts where the one before ended
  const from = days === 1 && quote ? previousPrice(quote) : first[1];
  const to = days === 1 && quote ? quote.p : last[1];
  const period =
    days === ALL_DAYS ? `since ${shortDate(String(first[0]))}, ${yearOf(String(first[0]))}` : range.period;
  setHtml($('#st-g'), `${changeHtml(to - from, from)} ${period}`);
  setHtml($('#st-m'), '');
  drawValues(
    CHART,
    points.map(([at, value]) => ({ at, value })),
    'var(--invest)',
    days,
  );
}

function lotHtml(h: Holding, index: number, shares: number, paid: number | undefined, day: string) {
  const from = day && longTermFrom(day);
  const held = !from
    ? 'Add the day to see gains by age'
    : from <= clock.today
      ? 'Held for more than a year'
      : `More than a year on ${shortDate(from)}, ${yearOf(from)}`;
  const what = `${amountHeld(h.sym, shares)}${paid != null ? ` for ${money(paid)}` : ''}`;
  return `<li><div><b>${what}</b><small class="mute">${held}</small></div><label>Bought on<input type="date" data-lot="${esc(h.id)}:${index}" value="${esc(day)}" max="${clock.today}" /></label></li>`;
}
function positionHtml(h: Holding) {
  const value = holdingValue(h);
  const undated = undatedShares(h);
  const gain =
    h.cost != null
      ? `${changeHtml(value - h.cost, h.cost)} since you bought`
      : 'Add what you paid to see your gain';
  const lots = lotsOf(h).map((lot, i) => lotHtml(h, i, lot.sh, lot.c, lot.d));
  if (undated > 0) {
    lots.push(lotHtml(h, -1, undated, lots.length ? undefined : h.cost, ''));
  }
  return `<div class="po"><div class="hd"><div><h4>${esc(findAccount(h.acct)?.name ?? 'Not in an account')}</h4><p>${amountHeld(h.sym, h.sh)} worth <b>${money(value)}</b></p><p>${gain}</p></div><button data-ed="hold:${esc(h.id)}">Edit or sell</button></div><ul>${lots.join('')}</ul></div>`;
}
function ownHtml(symbol: string, held: Holding[]) {
  if (!held.length) {
    const none = '<p class="mute">You do not own any of it here.</p>';
    return dividendTotal(symbol) > 0 ? none + dividendsHtml(symbol) : none;
  }
  return groupBy(held, (h) => h.acct ?? '')
    .flatMap(([, list]) => list)
    .map(positionHtml)
    .join('')
    .concat(isCrypto(symbol) ? '' : dividendsHtml(symbol));
}

function keyFactsHtml(symbol: string, facts: StockFacts) {
  const year = dailyPrices(symbol)
    .filter(([day]) => day >= addDays(clock.today, -365))
    .map(([, price]) => price);
  const high = facts.high ?? (year.length ? Math.max(...year) : 0);
  const low = facts.low ?? (year.length ? Math.min(...year) : 0);
  const quote = quoteFor(symbol);
  const all: [string, string | false | undefined][] = [
    ['Closed before at', quote && quote.pc !== quote.p ? priceMoney(previousPrice(quote)) : ''],
    ['Highest in a year', high > 0 && priceMoney(high)],
    ['Lowest in a year', low > 0 && priceMoney(low)],
    ['Whole company', !!facts.cap && facts.cap > 0 && moneyCompact(facts.cap * 1e6)],
    ['Price to earnings', !!facts.pe && facts.pe > 0 && facts.pe.toFixed(1)],
    ['Dividend a year', !!facts.yield && facts.yield > 0 && `${facts.yield.toFixed(2)}%`],
    ['Business', facts.industry],
    ['On the market since', facts.ipo && isIsoDate(facts.ipo) && yearOf(facts.ipo)],
  ];
  return all
    .filter(([, value]) => value)
    .map(([name, value]) => `<div><dt>${name}</dt><dd>${esc(value)}</dd></div>`)
    .join('');
}

async function changeLotDay(input: HTMLInputElement) {
  const [id, index] = input.dataset.lot!.split(':') as [string, string];
  const old = records.hold.find((h) => h.id === id);
  const day = input.value as IsoDate | '';
  if (!old) {
    return;
  }
  if (day && (!isIsoDate(day) || day > clock.today)) {
    input.value = lotsOf(old)[Number(index)]?.d ?? '';
    toast('The day you bought it cannot be in the future.');
    return;
  }
  await saveRecord('hold', setLotDay(old, Number(index), day));
  toast('Day saved', () => saveRecord('hold', old));
}

export function openStockPage(symbol: string) {
  openStock.symbol = symbol;
  location.hash = '#/stock';
}
export function initStockPage() {
  followValues(CHART, '#st-r');
  document.addEventListener('click', (event) => {
    const symbol = closest(event, '[data-stock]')?.dataset.stock;
    const control = closest(event, 'button,a,input,select');
    if (symbol && (!control || control.dataset.stock)) {
      openStockPage(symbol);
    }
  });
  $('#st-rng').addEventListener('click', (event) => {
    const days = Number(closest(event, '[data-range]')?.dataset.range);
    if (days) {
      chartRange.stock = days;
      drawStock();
      $(`#st-rng [data-range="${days}"]`).focus();
    }
  });
  $('#st-own').addEventListener('change', (event) => {
    if (event.target instanceof HTMLInputElement && event.target.dataset.lot) {
      void changeLotDay(event.target);
    }
  });
  $('#st-add').addEventListener('click', () => openForStock(openStock.symbol, 'own'));
  $('#st-w').addEventListener('click', () => openForStock(openStock.symbol, 'watch'));
  onLockScreen(() => {
    openStock.symbol = '';
    if (location.hash === '#/stock') {
      location.hash = '#/invest';
    }
    drawStock();
  });
}
