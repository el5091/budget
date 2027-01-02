/* The Invest page: what the shares are worth, the line over time, the mix, facts, the lists and the news. */
import {
  dailyPrices,
  fillHistories,
  filling,
  forgetMarket,
  newsAbout,
  onMarket,
  recentForAll,
  retryFilling,
  withoutHistory,
} from '../app/market.ts';
import { onPriceStatus, priceStatus, refreshPrices } from '../app/prices.ts';
import { DAY_MS, addDays, shortDate, toIsoDate, yearOf } from '../lib/dates.ts';
import { $, $button, $select, closest, esc, optionHtml, setHtml } from '../lib/dom.ts';
import { changeHtml, money, moneyWhole, priceMoney, startsUpper } from '../lib/format.ts';
import { groupBy, sumBy, wholePercents } from '../lib/numbers.ts';
import { amountHeld, mixOf, nameOf, shownSymbol } from '../model/assets.ts';
import type { MixPart } from '../model/assets.ts';
import { balanceOf, findAccount } from '../model/balances.ts';
import {
  INDEX,
  dailySnapshots,
  gainSinceBought,
  holdingValue,
  isComparable,
  isListed,
  latestPrices,
  ownedHoldings,
  previousPrice,
  quoteFor,
  sharesValue,
} from '../model/holdings.ts';
import { yearlyLimits } from '../model/limits.ts';
import { lotsOf, undatedShares } from '../model/lots.ts';
import { boughtBetween, compareWithIndex, sharesOn, valueOver } from '../model/priceHistory.ts';
import type { PricePoint, ValuePoint } from '../model/priceHistory.ts';
import { dividendTotal } from '../model/dividends.ts';
import { portfolioFacts } from '../model/stockFacts.ts';
import { STOCK_SORTS, inOrder, investSettings } from '../model/stockOrder.ts';
import type { Holding, IsoDate, StockSort } from '../model/types.ts';
import { MAIN_LIST, watchedIn, watchlists } from '../model/watchlists.ts';
import { clock } from '../state/clock.ts';
import { records, saveRecord } from '../state/records.ts';
import { chartRange } from '../state/screen.ts';
import { session } from '../state/session.ts';
import { openForList } from './addStock.ts';
import { onLockScreen } from './lockScreen.ts';
import { forgetPart, isPartShown, suggestPart } from './parts.ts';
import { newsHtml } from './news.ts';
import { changeDay, dayChange, factsHtml, label, stockButton } from './stockBits.ts';
import { drawStock } from './stockPage.ts';
import {
  ALL_DAYS,
  RANGES,
  clearValues,
  drawValues,
  followValues,
  rangeButtons,
  sparkline,
} from './valueChart.ts';
import { openWatchlist } from './watchlists.ts';

const CHART = '#iv-c';
const HEADLINES = 6;

const listNames = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join('');

export function drawInvestments() {
  const owned = ownedHoldings().filter((h) => h.sh > 0);
  const watched = records.hold.filter((h) => h.watch);
  const hasLists = watchlists().length > 1;
  const hasAny = !!session.key && (owned.length + watched.length > 0 || hasLists);
  $('#iv-e').hidden = hasAny;
  $('#iv-b').hidden = !hasAny;
  $('#iv-pv').hidden = !hasAny;
  suggestPart(owned.length || !watched.length ? 'iv-own' : 'iv-watch');
  drawTotals(owned);
  drawPriceStatus(hasAny);
  drawOrder('#iv-so', '#iv-up', owned.length > 1);
  drawOrder('#iv-wso', '#iv-wup', watched.length > 1);
  $('#iv-none').hidden = owned.length > 0;
  setHtml($('#iv-l'), hasAny ? groupsHtml(owned) : '');
  setHtml($('#iv-w'), hasAny ? watchedHtml() : '');
  drawChart(owned, hasAny && owned.length > 0);
  const isOpen = hasAny && !$('[data-v=invest]').hidden;
  if (isOpen && isPartShown('iv-more')) {
    drawInsights(owned, cashBeside(owned));
  } else {
    clearInsights();
  }
  if (!isOpen) {
    return;
  }
  const symbols = [...new Set(owned.map((h) => h.sym))];
  void fillHistories(owned.some(isComparable) ? [...new Set([...symbols, INDEX])] : symbols);
}
/** Cash in the accounts that hold shares. */
function cashBeside(owned: Holding[]) {
  const accounts = new Set(owned.map((h) => findAccount(h.acct)).filter((a) => a !== undefined));
  return sumBy([...accounts], (a) => balanceOf(a) - sharesValue(a.id));
}

function drawTotals(owned: Holding[]) {
  const value = sumBy(owned, holdingValue);
  const before = sumBy(owned, (h) => {
    const quote = quoteFor(h.sym);
    return quote ? h.sh * previousPrice(quote) : holdingValue(h);
  });
  $('#iv-v').textContent = money(value);
  $('#iv-d').innerHTML = owned.length ? `${changeHtml(value - before, before)} ${changeDay(owned)}` : '';
  $('#iv-s').hidden = !owned.length;

  const { gain, paid, unknown } = gainSinceBought(owned);
  const hasPaid = unknown.length < owned.length;
  $('#iv-p').innerHTML = hasPaid ? changeHtml(gain, paid) : owned.length ? '—' : '';
  $('#iv-pd').textContent = hasPaid ? money(paid) : owned.length ? '—' : '';
  $('#iv-ca').textContent = owned.some((h) => findAccount(h.acct))
    ? money(cashBeside(owned))
    : owned.length
      ? '—'
      : '';
  $('#iv-pn').textContent = unknown.length
    ? `Without ${listNames([...new Set(unknown)].map(shownSymbol))}: tap ${unknown.length === 1 ? 'it' : 'them'} to add what you paid.`
    : '';
  drawComparison(owned);
}

function drawPriceStatus(hasAny: boolean) {
  const missing = priceStatus.notFound.filter((symbol) =>
    records.hold.some((h) => h.sym === symbol && isListed(h) && isPartShown(h.watch ? 'iv-watch' : 'iv-own')),
  );
  const notFound = missing.length
    ? `No price found for ${missing.map(shownSymbol).join(', ')}. Tap it to type one in.`
    : '';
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
/** The sort menu and its direction, above one list. */
function drawOrder(menu: string, direction: string, isShown: boolean) {
  const { sort = 'worth', up } = investSettings();
  $(menu).closest<HTMLElement>('.ivo')!.hidden = !isShown;
  setHtml($(menu), STOCK_SORTS.map((s) => optionHtml(s.key, s.name)).join(''));
  $select(menu).value = sort;
  const [low, high] =
    sort === 'name'
      ? ['A to Z', 'Z to A']
      : sort === 'bought'
        ? ['Oldest first', 'Newest first']
        : ['Lowest first', 'Highest first'];
  $(direction).textContent = up ? low! : high!;
}
const dayColumn = (holdings: Holding[]) => {
  const day = changeDay(holdings).replace(/^on (the )?/, '');
  return startsUpper(day);
};
const nameHtml = (h: Holding) => {
  const name = nameOf(h);
  return `<div class="hn">${stockButton(h.sym)}${name ? ` <span class="mute">${esc(name)}</span>` : ''}</div>`;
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
const LINE_DAYS = 30;
/** The last month, small. */
const rowLine = (symbol: string) =>
  sparkline(
    dailyPrices(symbol)
      .filter(([day]) => day >= addDays(clock.today, -LINE_DAYS))
      .map(([, price]) => price),
  );
function ownedRow(h: Holding, total: number) {
  const quote = quoteFor(h.sym);
  const value = holdingValue(h);
  const count = `${amountHeld(h.sym, h.sh)}${quote ? ` · ${priceMoney(quote.p)}` : ''}`;
  const sinceBought =
    h.cost != null
      ? `${changeHtml(value - h.cost, h.cost)} ${label('in all')}`
      : '<span class="mute">Add what you paid</span>';
  const percent = total > 0 ? Math.round((value / total) * 100) : 0;
  return `<div class="hr" data-stock="${esc(h.sym)}">${nameHtml(h)} ${rowLine(h.sym)} <div class="hq mute">${count}</div> <div class="hd1">${dayChange(quote, h.sh)}</div> <div class="hd2">${sinceBought}</div> <div class="hs"><span>${percent}%<span class="hl"> of your shares</span></span><progress max="100" value="${percent}" aria-hidden="true"></progress></div> <span class="num">${money(value)}</span></div>`;
}
function watchedRow(h: Holding) {
  const quote = quoteFor(h.sym);
  return `<div class="hr w" data-stock="${esc(h.sym)}">${nameHtml(h)} ${rowLine(h.sym)} <div class="hd1">${dayChange(quote)}</div> <span class="num">${quote ? priceMoney(quote.p) : '—'}</span> <button class="x" data-del="hold:${esc(h.id)}" aria-label="Stop watching ${esc(h.sym)}">×</button></div>`;
}
/** One group a list. The first is left out while it is empty and there are others, which were made on purpose. */
function watchedHtml() {
  const lists = watchlists();
  return lists
    .map(({ id, name }) => ({ id, name, watched: inOrder(watchedIn(id), investSettings()) }))
    .filter(({ id, watched }) => id !== MAIN_LIST || watched.length || lists.length === 1)
    .map(({ id, name, watched }) => {
      const columns: Column[] = watched.length
        ? [
            { text: dayColumn(watched), sort: 'day' },
            { text: '' },
            { text: '' },
            { text: 'Price', sort: 'worth' },
          ]
        : [];
      const actions = `<button class="lnk" data-list="${esc(id)}" aria-label="Edit ${esc(name)}">Edit watchlist</button> <button class="lnk" data-list-add="${esc(id)}" aria-label="Add a stock to ${esc(name)}">Add stock</button>`;
      const rows = watched.map(watchedRow).join('') || '<p class="hr mute">Nothing on this list yet.</p>';
      return groupHtml(esc(name), actions, columns, rows);
    })
    .join('');
}

/** What the chart shows: a line, the gain over it, and a note. */
interface Line {
  points: ValuePoint[];
  gain: number;
  from: number;
  period: string;
  note: string;
}
const NO_LINE: Line = { points: [], gain: 0, from: 0, period: '', note: '' };

/** From past prices; null until those have arrived. */
function lineFromPrices(owned: Holding[], days: number): Line | null {
  const symbols = [...new Set(owned.map((h) => h.sym))];
  const known = symbols.filter((s) => dailyPrices(s).length);
  const isReady = known.length > 0 && known.length + withoutHistory(symbols).length === symbols.length;
  if (!isReady) {
    return null;
  }
  const lots = owned.flatMap(lotsOf);
  const start = lots.length
    ? lots.reduce((first, lot) => (lot.d < first ? lot.d : first), clock.today)
    : addDays(clock.today, -365);
  const wanted = days === ALL_DAYS ? start : addDays(clock.today, -days);
  // one without past prices counts at today's price all along
  const pricesOf = (symbol: string): PricePoint<IsoDate>[] => {
    const prices = dailyPrices(symbol);
    const price = quoteFor(symbol)?.p;
    return prices.length ? prices : price ? [[clock.today, price]] : [];
  };
  const values = valueOver(owned, pricesOf, (h, at) => sharesOn(h, String(at)));
  const inRange = values.filter((v) => String(v.at) >= wanted);
  const points = inRange.slice(
    Math.max(
      0,
      inRange.findIndex((v) => v.value > 0),
    ),
  );
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || first === last) {
    return null;
  }
  const from = String(first.at);
  const added = boughtBetween(owned, pricesOf, from, String(last.at));
  const isLate = days === ALL_DAYS || from > addDays(wanted, 4);
  const notes = [
    owned.some((h) => undatedShares(h) > 0) && 'Shares without a purchase day are counted all along.',
    withoutHistory(symbols).length > 0 &&
      `No past prices for ${listNames(withoutHistory(symbols).map(shownSymbol))}, so today's price is used.`,
  ];
  return {
    points,
    gain: last.value - first.value - added,
    from: first.value + added,
    period: isLate
      ? `since ${shortDate(from)}${from < addDays(clock.today, -300) ? `, ${yearOf(from)}` : ''}`
      : periodOf(days),
    note: notes.filter(Boolean).join(' '),
  };
}
const periodOf = (days: number) => RANGES.find((r) => r.days === days)!.period;

/** From the value kept each day the app was opened. */
function lineFromSnapshots(days: number): Line {
  const from = addDays(clock.today, -days);
  const list = dailySnapshots()
    .filter((s) => s.d >= from && s.d <= clock.today)
    .sort((a, b) => (a.d < b.d ? -1 : 1));
  const first = list[0];
  const last = list.at(-1);
  if (!first || !last || first === last) {
    return NO_LINE;
  }
  const isLate = first.d > addDays(from, 1) && days > 7;
  return {
    points: list.map((s) => ({ at: s.d, value: s.v })),
    gain: last.g - first.g,
    from: 0,
    period: isLate ? `since ${shortDate(first.d)}` : periodOf(days),
    note: '',
  };
}
/** Within the last day. */
function lineOfToday(owned: Holding[]): Line {
  const symbols = [...new Set(owned.map((h) => h.sym))];
  const { prices, waiting, problem } = recentForAll(symbols);
  if (waiting || problem) {
    const left = `Loading prices: ${symbols.length - waiting} of ${symbols.length}. The free service answers a few a minute.`;
    return { ...NO_LINE, note: problem || left };
  }
  const end = Math.max(0, ...[...prices.values()].map((list) => Number(list.at(-1)?.[0] ?? 0)));
  const start = end - DAY_MS / 1000;
  const pricesOf = (symbol: string): PricePoint[] => {
    const list = (prices.get(symbol) ?? []).filter(([at]) => Number(at) > start);
    const price = quoteFor(symbol)?.p;
    return list.length ? list : price ? [[end, price]] : [];
  };
  const before = sumBy(owned, (h) => h.sh * (quoteFor(h.sym) ? previousPrice(quoteFor(h.sym)!) : 0));
  const now = sumBy(owned, (h) => (quoteFor(h.sym) ? holdingValue(h) : 0));
  return {
    points: valueOver(owned, pricesOf, (h) => h.sh),
    gain: now - before,
    from: before,
    period: changeDay(owned),
    note: '',
  };
}

function drawChart(owned: Holding[], isShown: boolean) {
  const days = chartRange.investments;
  setHtml($('#iv-rng'), rangeButtons(days));
  $('#iv-cw').hidden = !isShown;
  if (!isShown) {
    clearValues(CHART);
    setHtml($('#iv-g'), '');
    $('#iv-n').textContent = '';
    return;
  }
  const line = days === 1 ? lineOfToday(owned) : (lineFromPrices(owned, days) ?? lineFromSnapshots(days));
  const progress = filling.isRunning
    ? `Loading past prices: ${filling.done} of ${filling.total}. The free service answers a few a minute.`
    : filling.problem;
  $('#iv-n').textContent = [line.note, days === 1 ? '' : progress].filter(Boolean).join(' ');
  $('#iv-again').hidden = !filling.problem || days === 1;
  if (line.points.length < 2) {
    clearValues(CHART);
    const hint = days === 1 ? '' : 'Your line starts today and grows each day you open the app.';
    setHtml($('#iv-g'), hint && `<span class="mute">${hint}</span>`);
    return;
  }
  setHtml($('#iv-g'), `${changeHtml(line.gain, line.from)} ${line.period}`);
  drawValues(CHART, line.points, 'var(--invest)', days);
}

const MIX_COLORS: Record<MixPart['key'], string> = {
  funds: 'var(--invest)',
  stocks: 'var(--tax)',
  crypto: 'var(--needs)',
  cash: 'var(--savings)',
};
function drawMix(owned: Holding[], cash: number) {
  const parts = mixOf(owned, cash);
  const total = sumBy(parts, (p) => p.value);
  const percents = wholePercents(parts.map((p) => p.value));
  setHtml(
    $('#iv-mb'),
    parts
      .map(
        ({ key, name, value }) =>
          `<div data-tip="${name} · ${money(value)}" style="width:${(value / total) * 100}%;background:${MIX_COLORS[key]}"></div>`,
      )
      .join(''),
  );
  setHtml(
    $('#iv-ml'),
    parts
      .map(
        ({ key, name, value }, i) =>
          `<span class="chip"><i style="background:${MIX_COLORS[key]}"></i>${name} ${moneyWhole(value)} · ${percents[i]}%</span>`,
      )
      .join(''),
  );
}
function limitsHtml() {
  const year = yearOf(clock.today);
  const limits = yearlyLimits(year);
  return limits.length
    ? `<h3>Put in during ${year}</h3>${limits
        .map(
          ({ name, put, limit }) =>
            `<div class="lim"><p><span>${name}</span> <b>${moneyWhole(put)} of ${moneyWhole(limit)}</b></p><progress max="${limit}" value="${Math.min(put, limit)}" aria-label="${name}"></progress></div>`,
        )
        .join(
          '',
        )}<p class="mute">The IRS limit under age 50; from 50 on it is higher. Counts paychecks and transfers logged here, not what an employer adds.</p>`
    : '';
}
function drawInsights(owned: Holding[], cash: number) {
  drawMix(owned, cash);
  $('#iv-x').hidden = !owned.length;
  setHtml($('#iv-lm'), limitsHtml());
  setHtml($('#iv-kl'), factsHtml(portfolioFacts(owned)));
  setHtml($('#iv-nwl'), newsHtml(newsAbout(''), HEADLINES));
}
function clearInsights() {
  for (const part of ['#iv-mb', '#iv-ml', '#iv-lm', '#iv-kl', '#iv-nwl']) {
    setHtml($(part), '');
  }
}

/** What the same money would be worth in an index fund, and dividends received this year. */
function drawComparison(owned: Holding[]) {
  const index = dailyPrices(INDEX);
  const now = quoteFor(INDEX)?.p ?? index.at(-1)?.[1] ?? 0;
  const { paid, yours, index: other, isPartial } = compareWithIndex(owned, index, now);
  const isKnown = paid > 0 && now > 0;
  $('#iv-cmw').hidden = !isKnown;
  setHtml(
    $('#iv-cm'),
    isKnown ? `${changeHtml(other - paid, paid)}<small>Yours: ${changeHtml(yours - paid, paid)}</small>` : '',
  );
  $('#iv-cmn').textContent = isKnown
    ? `If you had bought an S&P 500 fund (${INDEX}) with the same money on the same days, without dividends.${isPartial ? ' Only counts shares with a purchase day and price.' : ''}`
    : '';
  const received = dividendTotal(undefined, `${yearOf(clock.today)}-01-01`);
  $('#iv-dvw').hidden = !received;
  $('#iv-dv').textContent = received ? money(received) : '';
}

export function initInvestments() {
  $('#iv-rng').addEventListener('click', (event) => {
    const days = Number(closest(event, '[data-range]')?.dataset.range);
    if (days) {
      chartRange.investments = days;
      drawInvestments();
      $(`#iv-rng [data-range="${days}"]`).focus();
    }
  });
  followValues(CHART, '#iv-rd');
  $('#iv-again').addEventListener('click', () => {
    retryFilling();
    drawInvestments();
  });
  for (const menu of ['#iv-so', '#iv-wso']) {
    $(menu).addEventListener('change', () => {
      const sort = $select(menu).value as StockSort;
      if (sort !== (investSettings().sort ?? 'worth')) {
        sortBy(sort);
      }
    });
  }
  for (const direction of ['#iv-up', '#iv-wup']) {
    $(direction).addEventListener('click', () => sortBy(investSettings().sort ?? 'worth'));
  }
  // each tab is drawn when it opens: the chart needs to know how wide it is, and news is only asked for when shown
  $('#iv-pv').addEventListener('click', drawInvestments);
  $('#iv-nl').addEventListener('click', () => openWatchlist());
  $('#iv-b').addEventListener('click', (event) => {
    const { list, listAdd } = closest(event, '[data-list],[data-list-add]')?.dataset ?? {};
    if (list) {
      openWatchlist(list);
    } else if (listAdd) {
      openForList(listAdd);
    }
    const sort = closest(event, '[data-sort]')?.dataset.sort as StockSort | undefined;
    if (sort) {
      const list = closest(event, '#iv-l,#iv-w')!.id;
      sortBy(sort);
      $(`#${list} [data-sort="${sort}"]`).focus();
    }
  });
  $('#iv-r').addEventListener('click', () => void refreshPrices({ force: true }));
  document.addEventListener('visibilitychange', () => void refreshPrices());
  onPriceStatus(drawInvestments);
  onMarket(() => {
    drawInvestments();
    drawStock();
  });
  onLockScreen(() => {
    forgetMarket();
    forgetPart('iv-own');
  });
}
