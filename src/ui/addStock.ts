/* Adding shares you own, or a stock to watch. */
import {
  MAX_SYMBOLS,
  PRICE_ERRORS,
  fetchQuotes,
  priceErrorCode,
  saveQuotes,
  typedQuote,
} from '../app/prices.ts';
import { $, $$, $input, $select, esc, optionHtml, setHtml } from '../lib/dom.ts';
import { clearInputs, numberOf, onSubmit, textOf } from '../lib/forms.ts';
import { changeHtml, formatShares, money, plural, priceMoney } from '../lib/format.ts';
import { newId, roundCents, roundShares } from '../lib/numbers.ts';
import { shownSymbol } from '../model/assets.ts';
import { assetAccounts, balanceOf, findAccount } from '../model/balances.ts';
import { listedSymbols, ownedHoldings, sharesValue } from '../model/holdings.ts';
import { lotsOf, withLots } from '../model/lots.ts';
import type { Holding, Quote } from '../model/types.ts';
import { TICKER_PATTERN } from '../model/validate.ts';
import { MAIN_LIST, isWatchedIn, watchedIn, watchlists } from '../model/watchlists.ts';
import { clock } from '../state/clock.ts';
import { deleteRecord, records, saveRecord } from '../state/records.ts';
import { session } from '../state/session.ts';
import { fillAccountSelect } from './accounts.ts';
import { closeAddDialog, isAddOpen, openAddDialog, showAddError } from './addDialog.ts';
import { onLockScreen } from './lockScreen.ts';
import { showPart } from './parts.ts';
import { dayChange } from './stockBits.ts';
import { initStockSearch, knownName } from './stockSearch.ts';
import { toast } from './toast.ts';

export function drawStockForm() {
  const suggested = records.acct.find((a) => a.type === 'invest')?.id;
  fillAccountSelect($select('#h-acct'), assetAccounts(), { empty: 'Not tracked', suggested });
  const chosen = $select('#h-li').value;
  const lists = watchlists();
  setHtml($('#h-li'), lists.map((l) => optionHtml(l.id, l.name)).join(''));
  $select('#h-li').value = lists.some((l) => l.id === chosen) ? chosen : MAIN_LIST;
  updateFields();
}
/** Opens the form ready to follow a stock on this list. */
export function openForList(listId: string) {
  $select('#h-kind').value = 'watch';
  $select('#h-li').value = listId;
  updateFields();
  openAddDialog('hold');
}
/** Opens the form with a stock already chosen. */
export function openForStock(symbol: string, kind: 'own' | 'watch') {
  $select('#h-kind').value = kind;
  $input('#h-sym').value = symbol;
  updateFields();
  openAddDialog('hold');
  void loadPreview();
}
function updateFields() {
  const isWatching = $select('#h-kind').value === 'watch';
  for (const element of $$('.hown')) {
    element.hidden = isWatching;
  }
  $('#h-lw').hidden = !isWatching;
  $('#h-inw').hidden = isWatching || !$select('#h-acct').value;
}

/** The price of the stock in the box, shown before anything is saved. */
let preview: { symbol: string; quote: Quote; at: number } | null = null;
const PREVIEW_LIFE_MS = 5 * 60_000;
const previewOf = (symbol: string) =>
  preview?.symbol === symbol && Date.now() - preview.at < PREVIEW_LIFE_MS ? preview.quote : null;

async function loadPreview() {
  const { symbol } = readForm();
  if (!TICKER_PATTERN.test(symbol) || previewOf(symbol) || !navigator.onLine) {
    return;
  }
  const result = await lookUp(symbol);
  if (session.key && readForm().symbol === symbol && 'quote' in result) {
    preview = { symbol, quote: result.quote, at: Date.now() };
    drawPreview();
  }
}
function drawPreview() {
  const { symbol, isWatching, shares, costPerShare } = readForm();
  const quote = previewOf(symbol);
  $('#h-sum').hidden = !quote;
  if (!quote) {
    return setHtml($('#h-sum'), '');
  }
  const name = knownName(symbol);
  const worth = roundCents(shares * quote.p);
  const paid = shares * costPerShare;
  const gain = paid > 0 ? `, ${changeHtml(worth - paid, paid)} since you bought` : '';
  const total =
    !isWatching && shares > 0
      ? ` <p>${formatShares(shares)} ${plural(shares, 'share is', 'shares are')} worth <b>${money(worth)}</b>${gain}</p>`
      : '';
  setHtml(
    $('#h-sum'),
    `<div><b>${esc(symbol)}</b>${name ? ` <span>${esc(name)}</span>` : ''}</div> <div><b>${priceMoney(quote.p)}</b> ${dayChange(quote)}</div>${total}`,
  );
}

interface NewStock {
  symbol: string;
  isWatching: boolean;
  shares: number;
  costPerShare: number;
  accountId: string;
  listId: string;
  /** The day they were bought, if given. */
  bought: string;
  /** The account's typed-in balance, or its cash, already covers these shares. */
  isInBalance: boolean;
}
const readForm = (): NewStock => ({
  symbol: textOf('#h-sym').toUpperCase(),
  isWatching: $select('#h-kind').value === 'watch',
  shares: roundShares(numberOf('#h-sh')),
  costPerShare: numberOf('#h-cost'),
  accountId: $select('#h-acct').value,
  bought: $input('#h-on').value,
  listId: $select('#h-li').value || MAIN_LIST,
  isInBalance: $input('#h-in').checked,
});
function problemWith({ symbol, isWatching, shares, bought, listId }: NewStock) {
  if (!TICKER_PATTERN.test(symbol)) {
    return 'Choose a stock from the list, or type its ticker, like AAPL.';
  }
  if (!isWatching && !(shares > 0)) {
    return 'Enter how many shares you have.';
  }
  if (!isWatching && bought > clock.today) {
    return 'The day you bought it cannot be in the future.';
  }
  const isOwned = listId === MAIN_LIST && ownedHoldings().some((h) => h.sym === symbol && h.sh > 0);
  if (isWatching && (isOwned || isWatchedIn(symbol, listId))) {
    return `${symbol} is already on your list.`;
  }
  const symbols = listedSymbols();
  return !symbols.includes(symbol) && symbols.length >= MAX_SYMBOLS
    ? `The list holds up to ${MAX_SYMBOLS} different stocks.`
    : '';
}

async function lookUp(symbol: string): Promise<{ quote: Quote } | { problem: string }> {
  try {
    const quote = (await fetchQuotes([symbol]))[symbol];
    return quote
      ? { quote }
      : { problem: `No price found for ${symbol}. Check the symbol, or type its price.` };
  } catch (error) {
    return { problem: PRICE_ERRORS[priceErrorCode(error)].whileAdding };
  }
}

/** The holding to save: a new one, or more shares of one already there. */
function buildHolding(stock: NewStock, price: number, existing: Holding | undefined): Holding {
  const { symbol, shares, costPerShare, accountId } = stock;
  if (stock.isWatching) {
    const list = stock.listId === MAIN_LIST ? {} : { list: stock.listId };
    return { id: newId(), sym: symbol, watch: true, sh: 0, ...list };
  }
  const value = roundCents(shares * price);
  const account = findAccount(accountId);
  const isCovered = stock.isInBalance && !!account;
  const cash = account ? Math.max(0, balanceOf(account) - sharesValue(accountId)) : 0;
  const off = isCovered ? Math.min(value, roundCents(cash)) : 0;
  const paid = costPerShare > 0 ? shares * costPerShare : null;
  const { bought } = stock;
  const lot = { d: bought, sh: shares, ...(paid === null ? {} : { c: roundCents(paid) }) };
  const lots = [...(existing ? lotsOf(existing) : []), ...(bought ? [lot] : [])];
  if (!existing) {
    const holding = { id: newId(), sym: symbol, acct: accountId, sh: shares, base: value, off };
    const cost = paid === null ? {} : { cost: roundCents(paid) };
    return withLots({ ...holding, in: isCovered, since: clock.today, ...cost }, lots);
  }
  const more = {
    ...existing,
    sh: roundShares(existing.sh + shares),
    base: roundCents((existing.base ?? 0) + value),
    off: roundCents((existing.off ?? 0) + off),
    ...(existing.cost == null ? {} : { cost: roundCents(existing.cost + (paid ?? value)) }),
  };
  return withLots(more, lots);
}

let isLookingUp = false;
async function addStock() {
  if (isLookingUp) {
    return;
  }
  const stock = readForm();
  const { symbol, isWatching, accountId } = stock;
  const typedPrice = numberOf('#h-px');
  const problem = problemWith(stock);
  if (problem) {
    return showAddError(problem);
  }
  let quote = typedPrice > 0 ? typedQuote(typedPrice) : previewOf(symbol);
  if (!quote) {
    isLookingUp = true;
    showAddError('Looking up the price…');
    const result = await lookUp(symbol);
    isLookingUp = false;
    if (!session.key || !isAddOpen()) {
      return; // locked or closed while waiting
    }
    if ('problem' in result) {
      showAddError(result.problem);
      $('#h-pxw').hidden = false;
      return;
    }
    ({ quote } = result);
  }
  await saveQuotes({ [symbol]: quote });

  const existing = isWatching
    ? undefined
    : ownedHoldings().find((h) => h.sym === symbol && h.acct === accountId && h.sh > 0);
  const name = knownName(symbol);
  const holding = { ...buildHolding(stock, quote.p, existing), ...(name ? { name } : {}) };
  showPart(isWatching ? 'iv-watch' : 'iv-own');
  await saveRecord('hold', holding);
  const watched = watchedIn(MAIN_LIST).find((h) => h.sym === symbol);
  if (!isWatching && watched) {
    deleteRecord('hold', watched.id);
  }
  showAddError('');
  closeAddDialog();
  clearInputs('#h-sym', '#h-sh', '#h-cost', '#h-px', '#h-on');
  $('#h-pxw').hidden = true;
  drawPreview();
  toast(isWatching ? `Watching ${shownSymbol(symbol)}` : `${shownSymbol(symbol)} added`, () =>
    existing ? saveRecord('hold', existing) : deleteRecord('hold', holding.id),
  );
}

export function initAddStock() {
  $('#h-kind').addEventListener('change', updateFields);
  $('#h-acct').addEventListener('change', updateFields);
  $('#h-sym').addEventListener('input', () => {
    $('#h-pxw').hidden = true;
    clearInputs('#h-px');
    showAddError('');
  });
  initStockSearch();
  for (const type of ['input', 'change']) {
    $('#f-hold').addEventListener(type, drawPreview);
  }
  $('#h-sym').addEventListener('change', () => void loadPreview());
  onLockScreen(() => {
    preview = null;
    drawPreview();
  });
  onSubmit('#f-hold', addStock, showAddError);
}
