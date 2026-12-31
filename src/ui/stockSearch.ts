/* Suggestions in the stock box: type a company or a ticker, choose from the list. */
import { withTimeout } from '../lib/async.ts';
import { $, $input, esc, setHtml } from '../lib/dom.ts';
import {
  brandMatches,
  brandName,
  isWorthSearching,
  mergeStocks,
  stillMatching,
} from '../model/stockNames.ts';
import type { StockName } from '../model/stockNames.ts';
import { session } from '../state/session.ts';
import { onLockScreen } from './lockScreen.ts';
import { isChoosingItem, showSuggestions } from './picker.ts';

const TYPING_PAUSE_MS = 350;
const SEARCH_TIMEOUT_MS = 8000;

let shown: StockName[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

/** Names seen so far, to save with the stock. */
const names = new Map<string, string>();
export const knownName = (symbol: string) => names.get(symbol) ?? brandName(symbol);

function offer(stocks: StockName[]) {
  shown = stocks;
  stocks.forEach(({ s, n }) => names.set(s, n));
  setHtml($('#h-list'), stocks.map(({ s, n }) => `<option value="${esc(s)}">${esc(n)}</option>`).join(''));
}

async function search(typed: string) {
  let found: unknown;
  try {
    found = (await withTimeout(session.remote!.findStocks!(typed), SEARCH_TIMEOUT_MS)).found;
  } catch {
    return; // no suggestions then; a ticker can always be typed
  }
  const box = $input('#h-sym');
  if (session.key && box.value.trim() === typed) {
    offer(mergeStocks(typed, brandMatches(typed), found));
    showSuggestions(box);
  }
}

function onType() {
  clearTimeout(timer);
  const typed = $input('#h-sym').value.trim();
  if (isChoosingItem() || !isWorthSearching(typed)) {
    return offer([]);
  }
  // the picker shows these right after this
  offer(mergeStocks(typed, brandMatches(typed), stillMatching(typed, shown)));
  if (session.remote?.findStocks && navigator.onLine) {
    timer = setTimeout(() => void search(typed), TYPING_PAUSE_MS);
  }
}

export function initStockSearch() {
  $('#h-sym').addEventListener('input', onType);
  onLockScreen(() => {
    clearTimeout(timer);
    offer([]);
    names.clear();
    $input('#h-sym').value = '';
  });
}
