/* Adding shares you own, or a stock to watch. */
import {
  MAX_SYMBOLS,
  PRICE_ERRORS,
  fetchQuotes,
  priceErrorCode,
  saveQuotes,
  typedQuote,
} from '../app/prices.ts';
import { $, $$, $input, $select } from '../lib/dom.ts';
import { clearInputs, numberOf, onSubmit, textOf } from '../lib/forms.ts';
import { newId, roundCents, roundShares } from '../lib/numbers.ts';
import { assetAccounts, balanceOf, findAccount } from '../model/balances.ts';
import { isListed, listedSymbols, ownedHoldings, sharesValue } from '../model/holdings.ts';
import type { Holding, Quote } from '../model/types.ts';
import { TICKER_PATTERN } from '../model/validate.ts';
import { clock } from '../state/clock.ts';
import { deleteRecord, records, saveRecord } from '../state/records.ts';
import { session } from '../state/session.ts';
import { fillAccountSelect } from './accounts.ts';
import { closeAddDialog, isAddOpen, showAddError } from './addDialog.ts';
import { initStockSearch } from './stockSearch.ts';
import { toast } from './toast.ts';

export function drawStockForm() {
  const suggested = records.acct.find((a) => a.type === 'invest')?.id;
  fillAccountSelect($select('#h-acct'), assetAccounts(), { empty: 'Not tracked', suggested });
  updateFields();
}
function updateFields() {
  const isWatching = $select('#h-kind').value === 'watch';
  for (const element of $$('.hown')) {
    element.hidden = isWatching;
  }
  $('#h-inw').hidden = isWatching || !$select('#h-acct').value;
}

interface NewStock {
  symbol: string;
  isWatching: boolean;
  shares: number;
  costPerShare: number;
  accountId: string;
  /** The account's typed-in balance, or its cash, already covers these shares. */
  isInBalance: boolean;
}
const readForm = (): NewStock => ({
  symbol: textOf('#h-sym').toUpperCase(),
  isWatching: $select('#h-kind').value === 'watch',
  shares: roundShares(numberOf('#h-sh')),
  costPerShare: numberOf('#h-cost'),
  accountId: $select('#h-acct').value,
  isInBalance: $input('#h-in').checked,
});
function problemWith({ symbol, isWatching, shares }: NewStock) {
  if (!TICKER_PATTERN.test(symbol)) {
    return 'Choose a stock from the list, or type its ticker, like AAPL.';
  }
  if (!isWatching && !(shares > 0)) {
    return 'Enter how many shares you have.';
  }
  if (isWatching && records.hold.some((h) => h.sym === symbol && isListed(h))) {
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
    return { id: newId(), sym: symbol, watch: true, sh: 0 };
  }
  const value = roundCents(shares * price);
  const account = findAccount(accountId);
  const isCovered = stock.isInBalance && !!account;
  const cash = account ? Math.max(0, balanceOf(account) - sharesValue(accountId)) : 0;
  const off = isCovered ? Math.min(value, roundCents(cash)) : 0;
  const paid = costPerShare > 0 ? shares * costPerShare : null;
  if (!existing) {
    const holding = { id: newId(), sym: symbol, acct: accountId, sh: shares, base: value, off };
    const cost = paid === null ? {} : { cost: roundCents(paid) };
    return { ...holding, in: isCovered, since: clock.today, ...cost };
  }
  return {
    ...existing,
    sh: roundShares(existing.sh + shares),
    base: roundCents((existing.base ?? 0) + value),
    off: roundCents((existing.off ?? 0) + off),
    ...(existing.cost == null ? {} : { cost: roundCents(existing.cost + (paid ?? value)) }),
  };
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
  let quote = typedQuote(typedPrice);
  if (!(typedPrice > 0)) {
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
  const holding = buildHolding(stock, quote.p, existing);
  await saveRecord('hold', holding);
  const watched = records.hold.find((h) => h.watch && h.sym === symbol);
  if (!isWatching && watched) {
    deleteRecord('hold', watched.id);
  }
  showAddError('');
  closeAddDialog();
  clearInputs('#h-sym', '#h-sh', '#h-cost', '#h-px');
  $('#h-pxw').hidden = true;
  toast(isWatching ? `Watching ${symbol}` : `${symbol} added`, () =>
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
  onSubmit('#f-hold', addStock, showAddError);
}
