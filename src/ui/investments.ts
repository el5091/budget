import { onPriceStatus, priceStatus, refreshPrices } from '../app/prices.ts';
import { DAY_MS, addDays, parseDate, shortDate, toIsoDate } from '../lib/dates.ts';
import { $, $$, $button, $select, closest, esc, optionHtml, pressOnly, setHtml } from '../lib/dom.ts';
import { changeHtml, formatShares, money, plural } from '../lib/format.ts';
import { groupBy, sumBy } from '../lib/numbers.ts';
import { balanceOf, findAccount } from '../model/balances.ts';
import {
  dailySnapshots,
  gainSinceBought,
  holdingValue,
  isListed,
  latestPrices,
  ownedHoldings,
  previousPrice,
  quoteFor,
  sharesValue,
} from '../model/holdings.ts';
import { brandName } from '../model/stockNames.ts';
import { STOCK_SORTS, inOrder, investSettings } from '../model/stockOrder.ts';
import type { Holding, Quote, StockSort } from '../model/types.ts';
import { MAIN_LIST, watchedIn, watchlists } from '../model/watchlists.ts';
import { clock } from '../state/clock.ts';
import { records, saveRecord } from '../state/records.ts';
import { chartRange } from '../state/screen.ts';
import { session } from '../state/session.ts';
import { openForList } from './addStock.ts';
import { openWatchlist } from './watchlists.ts';
import { chartScale, clearChart, drawLineChart } from './chart.ts';

const CHART = '#iv-c';
const RANGE_NAMES: Record<number, string> = { 7: 'this week', 30: 'this month', 365: 'this year' };
const MAX_DOTS = 31;

/** Which day a price change is about: the market may have been closed today. */
function quoteDay(quote: Quote | null | undefined) {
  const day = quote?.t ? toIsoDate(new Date(quote.t * 1000)) : clock.today;
  return day === clock.today ? 'today' : `on ${shortDate(day)}`;
}
const listNames = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join('');
const isPresent = <T>(value: T | null): value is T => value !== null;

export function drawInvestments() {
  const owned = ownedHoldings().filter((h) => h.sh > 0);
  const watched = records.hold.filter((h) => h.watch);
  const hasLists = watchlists().length > 1;
  const hasAny = !!session.key && (owned.length + watched.length > 0 || hasLists);
  $('#iv-e').hidden = hasAny;
  $('#iv-b').hidden = !hasAny;
  drawTotals(owned, watched);
  drawPriceStatus(hasAny);
  drawOrder(owned.length + watched.length > 1);
  $('#iv-nl').hidden = !hasAny;
  setHtml($('#iv-l'), hasAny ? groupsHtml(owned) + watchedHtml() : '');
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
  $('#iv-s').hidden = !owned.length;

  const { gain, paid, unknown } = gainSinceBought(owned);
  const hasPaid = unknown.length < owned.length;
  const accounts = new Set(owned.map((h) => findAccount(h.acct)).filter((a) => a !== undefined));
  $('#iv-p').innerHTML = hasPaid ? changeHtml(gain, paid) : owned.length ? '—' : '';
  $('#iv-pd').textContent = hasPaid ? money(paid) : owned.length ? '—' : '';
  $('#iv-ca').textContent = accounts.size
    ? money(sumBy([...accounts], (a) => balanceOf(a) - sharesValue(a.id)))
    : owned.length
      ? '—'
      : '';
  $('#iv-pn').textContent = unknown.length
    ? `Without ${listNames([...new Set(unknown)])}: tap ${unknown.length === 1 ? 'it' : 'them'} to add what you paid.`
    : '';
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
  $('#iv-t').textContent = hasAny && checkedAt ? `Prices checked ${timeText(new Date(checkedAt))}` : '';
}
function timeText(time: Date) {
  const day = toIsoDate(time);
  const clockTime = time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `${day === clock.today ? '' : `${shortDate(day)}, `}${clockTime}`;
}

/** Labels stand above the columns, or beside each amount where there is no room for columns. */
const label = (text: string) => `<span class="hl">${text}</span>`;
interface Column {
  text: string;
  sort?: StockSort;
}
/** A heading that sorts, with an arrow on the one in use. */
function columnHtml({ text, sort }: Column) {
  if (!sort) {
    return `<span class="hh" aria-hidden="true">${text}</span>`;
  }
  const { sort: used = 'worth', up } = investSettings();
  const arrow = sort === used ? ` <i aria-hidden="true">${up ? '↑' : '↓'}</i>` : '';
  return `<button class="hh" data-sort="${sort}" aria-pressed="${sort === used}" aria-label="Sort by ${text}">${text}${arrow}</button>`;
}
const groupHtml = (title: string, note: string, columns: Column[], rows: string) =>
  `<div class="hg"><div class="hgt"><div><h3>${title}</h3><p class="mute">${note}</p></div>${columns.map(columnHtml).join('')}</div>${rows}</div>`;

/** The same column again turns it around; another one starts the way people expect. */
function sortBy(sort: StockSort) {
  const old = investSettings();
  const isSame = (old.sort ?? 'worth') === sort;
  const up = isSame ? !old.up : STOCK_SORTS.find((s) => s.key === sort)!.startsUp === true;
  void saveRecord('cfg', { ...old, sort, up });
}
function drawOrder(isShown: boolean) {
  const { sort = 'worth', up } = investSettings();
  for (const selector of ['#iv-sl', '#iv-up']) {
    $(selector).hidden = !isShown;
  }
  setHtml($('#iv-so'), STOCK_SORTS.map((s) => optionHtml(s.key, s.name)).join(''));
  $select('#iv-so').value = sort;
  const [low, high] =
    sort === 'name'
      ? ['A to Z', 'Z to A']
      : sort === 'bought'
        ? ['Oldest first', 'Newest first']
        : ['Lowest first', 'Highest first'];
  $('#iv-up').textContent = up ? low! : high!;
}
/** Every stock's change is about the same day, unless a price is older. */
const dayColumn = (holdings: Holding[]) => {
  const newest = Math.max(...holdings.map((h) => quoteFor(h.sym)?.t ?? 0));
  const day = quoteDay({ p: 0, pc: 0, t: newest });
  return day === 'today' ? 'Today' : day.replace('on ', '');
};
const nameHtml = (h: Holding) => {
  const name = h.name ?? brandName(h.sym);
  return `<div class="hn"><b>${esc(h.sym)}</b>${name ? ` <span class="mute">${esc(name)}</span>` : ''}</div>`;
};

function groupsHtml(owned: Holding[]) {
  const total = sumBy(owned, holdingValue);
  return groupBy(owned, (h) => h.acct ?? '')
    .map(([accountId, holdings]) => ({ accountId, holdings, shares: sumBy(holdings, holdingValue) }))
    .sort((a, b) => b.shares - a.shares)
    .map(({ accountId, holdings, shares }) => {
      const rows = inOrder(holdings, investSettings()).map((h) => ownedRow(h, total));
      const columns: Column[] = [
        { text: dayColumn(holdings), sort: 'day' },
        { text: 'Since you bought', sort: 'gain' },
        { text: 'Share' },
        { text: 'Worth', sort: 'worth' },
      ];
      const account = findAccount(accountId);
      if (!account) {
        return groupHtml('Not in an account', 'Not counted in net worth', columns, rows.join(''));
      }
      const cash = balanceOf(account) - shares;
      const note = `Shares ${money(shares)} · Cash ${money(cash)}`;
      return groupHtml(esc(account.name), note, columns, rows.join(''));
    })
    .join('');
}
export function dayChange(quote: Quote | null, shares = 1) {
  if (!quote) {
    return '<span class="mute">No price yet</span>';
  }
  const before = previousPrice(quote);
  return `${changeHtml(shares * (quote.p - before), shares * before)} ${label(quoteDay(quote))}`;
}
function ownedRow(h: Holding, total: number) {
  const quote = quoteFor(h.sym);
  const value = holdingValue(h);
  const count = `${formatShares(h.sh)} ${plural(h.sh, 'share')}${quote ? ` · ${money(quote.p)}` : ''}`;
  const sinceBought =
    h.cost != null
      ? `${changeHtml(value - h.cost, h.cost)} ${label('in all')}`
      : '<span class="mute">Add what you paid</span>';
  const percent = total > 0 ? Math.round((value / total) * 100) : 0;
  return `<div class="hr" data-ed="hold:${esc(h.id)}">${nameHtml(h)} <div class="hq mute">${count}</div> <div class="hd1">${dayChange(quote, h.sh)}</div> <div class="hd2">${sinceBought}</div> <div class="hs"><span>${percent}%<span class="hl"> of your shares</span></span><progress max="100" value="${percent}" aria-hidden="true"></progress></div> <span class="num">${money(value)}</span></div>`;
}
function watchedRow(h: Holding) {
  const quote = quoteFor(h.sym);
  return `<div class="hr w">${nameHtml(h)} <div class="hd1">${dayChange(quote)}</div> <span class="num">${quote ? money(quote.p) : '—'}</span> <button class="x" data-del="hold:${esc(h.id)}" aria-label="Stop watching ${esc(h.sym)}">×</button></div>`;
}
/** One group a list. The first is left out while it is empty; the others were made on purpose. */
function watchedHtml() {
  return watchlists()
    .map(({ id, name }) => ({ id, name, watched: inOrder(watchedIn(id), investSettings()) }))
    .filter(({ id, watched }) => id !== MAIN_LIST || watched.length)
    .map(({ id, name, watched }) => {
      const columns: Column[] = watched.length
        ? [
            { text: dayColumn(watched), sort: 'day' },
            { text: '' },
            { text: '' },
            { text: 'Price', sort: 'worth' },
          ]
        : [];
      const actions = `<button class="lk" data-list="${esc(id)}" aria-label="Edit ${esc(name)}">Edit list</button> <button class="lk" data-list-add="${esc(id)}" aria-label="Add a stock to ${esc(name)}">Add stock</button>`;
      const rows = watched.map(watchedRow).join('') || '<p class="hr mute">Nothing on this list yet.</p>';
      return groupHtml(esc(name), actions, columns, rows);
    })
    .join('');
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
    height: 240,
    left: 58,
    color: 'var(--invest)',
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
  $('#iv-so').addEventListener('change', () => {
    const sort = $select('#iv-so').value as StockSort;
    if (sort !== (investSettings().sort ?? 'worth')) {
      sortBy(sort);
    }
  });
  $('#iv-up').addEventListener('click', () => sortBy(investSettings().sort ?? 'worth'));
  $('#iv-nl').addEventListener('click', () => openWatchlist());
  $('#iv-l').addEventListener('click', (event) => {
    const { list, listAdd } = closest(event, '[data-list],[data-list-add]')?.dataset ?? {};
    if (list) {
      openWatchlist(list);
    } else if (listAdd) {
      openForList(listAdd);
    }
    const sort = closest(event, '[data-sort]')?.dataset.sort as StockSort | undefined;
    if (sort) {
      sortBy(sort);
      $(`#iv-l [data-sort="${sort}"]`).focus();
    }
  });
  $('#iv-r').addEventListener('click', () => void refreshPrices({ force: true }));
  document.addEventListener('visibilitychange', () => void refreshPrices());
  onPriceStatus(drawInvestments);
}
