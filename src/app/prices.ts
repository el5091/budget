/* Share prices. Only ticker symbols leave the device for them; see supabase/functions/prices. */
import { withTimeout } from '../lib/async.ts';
import { compactDate } from '../lib/dates.ts';
import { roundCents, roundPrice, sumBy } from '../lib/numbers.ts';
import {
  INDEX,
  LATEST_PRICES_ID,
  dailySnapshots,
  holdingDrift,
  holdingGain,
  holdingValue,
  isComparable,
  latestPrices,
  listedSymbols,
  ownedHoldings,
} from '../model/holdings.ts';
import type { DailySnapshot, Quote, Quotes } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { isLoaded, saveRecord } from '../state/records.ts';
import { session } from '../state/session.ts';
import type { PriceError } from '../sync/remote.ts';
import { findMissingNames } from './stockNames.ts';

/** The most different stocks. The price service answers 60 questions a minute. */
export const MAX_SYMBOLS = 60;
/** Keep in step with MAX in supabase/functions/prices/index.ts. */
const AT_ONCE = 30;
const REFRESH_EVERY_MS = 15 * 60_000;
const REQUEST_TIMEOUT_MS = 20_000;

/** What each problem means, and the short form used while adding a stock. */
export const PRICE_ERRORS: Record<PriceError, { text: string; whileAdding: string }> = {
  setup: {
    text: 'Automatic prices are not set up yet, so these are the last ones saved. You can type prices in: tap a stock.',
    whileAdding: 'Automatic prices are not set up yet. Type its price for now.',
  },
  key: {
    text: 'The price key is missing or was not accepted. Check FINNHUB_KEY in Supabase.',
    whileAdding: 'The price key is missing or was not accepted. You can type its price for now.',
  },
  old: {
    text: 'This needs the newest version of the prices function in Supabase. The README has the steps.',
    whileAdding: 'No price was found. You can type its price for now.',
  },
  history: {
    text: 'Charts of past prices need a second free key, TWELVEDATA_KEY. The README has the steps.',
    whileAdding: 'No price was found. You can type its price for now.',
  },
  busy: {
    text: 'Too many lookups in the last minute. Try again in a minute.',
    whileAdding: 'Too many lookups in the last minute. You can type its price for now.',
  },
  down: {
    text: 'The price service is not answering. Showing the last prices.',
    whileAdding: 'The price service is not answering. You can type its price for now.',
  },
  net: {
    text: 'Could not reach the price service. Showing the last prices.',
    whileAdding: 'Could not reach the price service. You can type its price for now.',
  },
};

export const priceStatus = { busy: false, error: '', notFound: [] as string[] };
let lastTry = 0;
let onStatus = () => {};
export const onPriceStatus = (listener: () => void) => {
  onStatus = listener;
};

export async function fetchQuotes(symbols: string[]): Promise<Quotes> {
  const answers: Quotes = {};
  for (let i = 0; i < symbols.length; i += AT_ONCE) {
    const part = symbols.slice(i, i + AT_ONCE);
    Object.assign(answers, (await withTimeout(session.remote!.prices!(part), REQUEST_TIMEOUT_MS))?.q);
  }
  const quotes: Quotes = {};
  for (const symbol of symbols) {
    const quote = Object.hasOwn(answers, symbol) ? answers[symbol] : undefined;
    const price = Number(quote?.p);
    if (quote && price > 0 && Number.isFinite(price)) {
      const previous = Number(quote.pc);
      quotes[symbol] = {
        p: roundPrice(price),
        pc: roundPrice(previous > 0 ? previous : price),
        t: Number(quote.t) || 0,
      };
    }
  }
  return quotes;
}

/** A browser cannot see the reply of a function that is not there, only that the call failed; if no price ever
    came, it was never set up. */
export function priceErrorCode(error: unknown): PriceError {
  const code = (error as { code?: string }).code ?? '';
  if (code === 'net' && navigator.onLine && !latestPrices()?.at) {
    return 'setup';
  }
  return Object.hasOwn(PRICE_ERRORS, code) ? (code as PriceError) : 'net';
}

export const saveQuotes = (quotes: Quotes, checkedAt = latestPrices()?.at ?? 0) =>
  saveRecord('mkt', { id: LATEST_PRICES_ID, at: checkedAt, q: { ...latestPrices()?.q, ...quotes } });
/** A price the person typed in. */
export const typedQuote = (price: number): Quote => ({ p: price, pc: price, t: 0 });

export async function refreshPrices({ force = false } = {}) {
  const symbols = listedSymbols();
  const canAsk =
    session.key && isLoaded() && session.remote?.prices && document.visibilityState === 'visible';
  if (!canAsk || priceStatus.busy || !symbols.length) {
    return;
  }
  const sinceLast = Math.abs(Date.now() - Math.max(latestPrices()?.at ?? 0, lastTry));
  if (!force && sinceLast < REFRESH_EVERY_MS) {
    return;
  }
  priceStatus.busy = true;
  lastTry = Date.now();
  onStatus();
  try {
    const isCompared = ownedHoldings().some(isComparable) && !symbols.includes(INDEX);
    const quotes = await fetchQuotes(isCompared ? [...symbols, INDEX] : symbols);
    if (!session.key) {
      return;
    }
    priceStatus.error = '';
    priceStatus.notFound = symbols.filter((s) => !quotes[s]);
    await saveQuotes(quotes, Date.now());
    void findMissingNames();
  } catch (error) {
    priceStatus.error = PRICE_ERRORS[priceErrorCode(error)].text;
  } finally {
    priceStatus.busy = false;
    if (session.key) {
      onStatus();
    }
  }
}

/** Keeps one closing record a day, for the chart and for past months' balances. */
export function saveDailySnapshot() {
  if (!session.key || !isLoaded()) {
    return;
  }
  const id = `d${compactDate(clock.today)}`;
  const before = dailySnapshots().find((s) => s.id === id);
  const holdings = ownedHoldings();
  if (!before && !holdings.length) {
    return;
  }
  const byAccount: Record<string, number> = {};
  for (const h of holdings) {
    if (h.acct) {
      byAccount[h.acct] = roundCents((byAccount[h.acct] ?? 0) + holdingDrift(h));
    }
  }
  const snapshot: DailySnapshot = {
    id,
    d: clock.today,
    v: roundCents(sumBy(holdings, holdingValue)),
    g: roundCents(sumBy(holdings, holdingGain)),
    a: byAccount,
  };
  const contents = (s: DailySnapshot) => JSON.stringify([s.v, s.g, Object.entries(s.a).sort()]);
  if (!before || contents(before) !== contents(snapshot)) {
    void saveRecord('mkt', snapshot);
  }
}
