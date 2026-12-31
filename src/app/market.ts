/* Past prices, news and company facts. Only tickers are asked for. The answers stay in memory, except past prices by
   day, which are saved because the free service allows few questions a minute. */
import { sleep, withTimeout } from '../lib/async.ts';
import { addDays } from '../lib/dates.ts';
import { newId } from '../lib/numbers.ts';
import { isCrypto } from '../model/assets.ts';
import { quoteFor } from '../model/holdings.ts';
import { packHistory, readPoints, unpackHistory } from '../model/priceHistory.ts';
import type { PricePoint } from '../model/priceHistory.ts';
import type { IsoDate, StockFacts } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { deleteRecords, isLoaded, records, saveRecord } from '../state/records.ts';
import { session } from '../state/session.ts';
import type { HistorySpan, PriceError } from '../sync/remote.ts';
import { PRICE_ERRORS } from './prices.ts';

const TIMEOUT_MS = 20_000;
const FRESH_MS = 10 * 60_000;
/** What failed may be asked again sooner. */
const RETRY_MS = 60_000;
/** Past prices are fetched again after this many days; until then the newest price fills the gap. */
const HISTORY_DAYS = 3;
/** Those not looked at for this long are thrown away. */
const KEEP_DAYS = 45;
/** The free plan answers 8 questions a minute; one is left for the page of a stock. */
const PER_MINUTE = 8;
const MINUTE_MS = 61_000;
const MAX_WAITS = 3;

export interface NewsItem {
  title: string;
  source: string;
  url: string;
  /** Seconds. */
  at: number;
  summary: string;
}
export type Answer<T> = { value: T } | { problem: string };

const answers = new Map<string, { at: number; promise: Promise<Answer<unknown>> }>();
let onArrival = () => {};
/** Called when something that was asked for has come. */
export const onMarket = (listener: () => void) => {
  onArrival = listener;
};
export function forgetMarket() {
  answers.clear();
  results.clear();
  Object.assign(filling, { isRunning: false, problem: '' });
}

const problemOf = (error: unknown): PriceError => {
  const code = (error as { code?: string }).code ?? '';
  return Object.hasOwn(PRICE_ERRORS, code) ? (code as PriceError) : 'net';
};
const textOf = (code: PriceError) =>
  code === 'net' || code === 'down' ? 'This could not be loaded right now.' : PRICE_ERRORS[code].text;

/** What has come so far, by question. */
const results = new Map<string, Answer<unknown>>();
/** Asks once, and again only when the answer is old. Returns what is known now; the rest arrives later. */
function lookUp<T>(name: string, ask: () => Promise<T>): Answer<T> | null {
  const known = answers.get(name);
  const last = results.get(name);
  const life = last && 'problem' in last ? RETRY_MS : FRESH_MS;
  const isOld = !known || Date.now() - known.at > life;
  if (isOld && session.key) {
    const { key } = session;
    const promise = ask().then(
      (value): Answer<T> => ({ value }),
      (error: unknown): Answer<T> => ({ problem: textOf(problemOf(error)) }),
    );
    answers.set(name, { at: Date.now(), promise });
    void promise.then((answer) => {
      if (session.key !== key) {
        return;
      }
      const old = results.get(name);
      if ('problem' in answer && old && 'value' in old) {
        return; // what came earlier is better than nothing
      }
      results.set(name, answer);
      onArrival();
    });
  }
  return (results.get(name) as Answer<T> | undefined) ?? null;
}
const missing = () => Promise.reject(Object.assign(new Error('old'), { code: 'old' }));

const text = (value: unknown) => (typeof value === 'string' ? value : '');
function readNews(found: unknown): NewsItem[] {
  const list = Array.isArray(found) ? (found as Record<string, unknown>[]) : [];
  return list
    .filter((n) => text(n?.h) && /^https:\/\//.test(text(n.u)) && Number.isFinite(n.t))
    .map((n) => ({
      title: text(n.h),
      source: text(n.s),
      url: text(n.u),
      at: Number(n.t),
      summary: text(n.d),
    }));
}
export const newsAbout = (symbol: string) =>
  lookUp(`news ${symbol}`, async () =>
    readNews((await withTimeout(session.remote?.news?.(symbol) ?? missing(), TIMEOUT_MS)).news),
  );

function readFacts(found: unknown): StockFacts {
  const facts = (found ?? {}) as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const name of ['cap', 'pe', 'high', 'low', 'beta', 'yield']) {
    if (typeof facts[name] === 'number' && Number.isFinite(facts[name])) {
      result[name] = facts[name];
    }
  }
  for (const name of ['industry', 'ipo']) {
    if (text(facts[name])) {
      result[name] = facts[name];
    }
  }
  return result;
}
export const factsAbout = (symbol: string) =>
  lookUp(`about ${symbol}`, async () =>
    readFacts((await withTimeout(session.remote?.about?.(symbol) ?? missing(), TIMEOUT_MS)).about),
  );

let askedAt: number[] = [];
/** Waits for a turn, so the service is never asked faster than it allows. */
async function takeTurn(isUrgent: boolean) {
  const { key } = session;
  for (;;) {
    askedAt = askedAt.filter((at) => Date.now() - at < MINUTE_MS);
    if (askedAt.length < (isUrgent ? PER_MINUTE : PER_MINUTE - 1)) {
      askedAt.push(Date.now());
      return;
    }
    await sleep(MINUTE_MS - (Date.now() - askedAt[0]!));
    if (!key || session.key !== key) {
      throw new Error('locked meanwhile');
    }
  }
}
async function fetchPoints(symbol: string, span: HistorySpan, isUrgent = false) {
  if (!isCrypto(symbol)) {
    await takeTurn(isUrgent);
  }
  const answer = await withTimeout(session.remote?.history?.(symbol, span) ?? missing(), TIMEOUT_MS);
  return readPoints(answer.points, span === 'years');
}
/** Prices within the last day or week. */
export const recentPrices = (symbol: string, span: 'day' | 'week') =>
  lookUp(`${span} ${symbol}`, () => fetchPoints(symbol, span, true));

/** The last day of everything owned; `waiting` says how many are still to come. */
export function recentForAll(symbols: string[]) {
  const prices = new Map<string, PricePoint[]>();
  let waiting = 0;
  let problem = '';
  for (const symbol of symbols) {
    const answer = lookUp(`day ${symbol}`, () => fetchPoints(symbol, 'day'));
    if (!answer) {
      waiting++;
    } else if ('problem' in answer) {
      ({ problem } = answer);
    } else {
      prices.set(symbol, answer.value);
    }
  }
  return { prices, waiting, problem };
}

const savedHistory = (symbol: string) =>
  records.hist.filter((r) => r.sym === symbol).sort((a, b) => (a.at < b.at ? 1 : -1))[0];
const isFresh = (at: IsoDate | undefined) => !!at && at >= addDays(clock.today, -HISTORY_DAYS);
const unpacked = new WeakMap<object, PricePoint<IsoDate>[]>();
/** Closing prices by day, with today's price at the end; empty if there are none yet. */
export function dailyPrices(symbol: string): PricePoint<IsoDate>[] {
  const saved = savedHistory(symbol);
  if (!saved) {
    return [];
  }
  const points = unpacked.get(saved) ?? unpackHistory(saved);
  unpacked.set(saved, points);
  const now = quoteFor(symbol)?.p;
  return now ? [...points.filter(([day]) => day < clock.today), [clock.today, now]] : points;
}
async function saveHistory(symbol: string, points: PricePoint[]) {
  if (session.key && points.length) {
    const unused = records.hist.filter((r) => r.at < addDays(clock.today, -KEEP_DAYS) && r.sym !== symbol);
    if (unused.length) {
      deleteRecords(
        'hist',
        unused.map((r) => r.id),
      );
    }
    const id = savedHistory(symbol)?.id ?? newId();
    await saveRecord('hist', {
      id,
      sym: symbol,
      at: clock.today,
      ...packHistory(points as PricePoint<IsoDate>[]),
    });
  }
}
/** The daily prices of one stock, for its page. */
export function loadDaily(symbol: string): Answer<null> | null {
  if (isFresh(savedHistory(symbol)?.at)) {
    return { value: null };
  }
  return lookUp(`years ${symbol}`, async () => {
    await saveHistory(symbol, await fetchPoints(symbol, 'years', true));
    return null;
  });
}

/** Getting the past prices of everything owned, a few at a time. */
export const filling = { isRunning: false, done: 0, total: 0, problem: '' };
const unknownThere = new Set<string>();
/** Those the service has no past prices for. */
export const withoutHistory = (symbols: string[]) => symbols.filter((s) => unknownThere.has(s));
export async function fillHistories(symbols: string[]) {
  const wanted = symbols.filter((s) => !isFresh(savedHistory(s)?.at) && !unknownThere.has(s));
  if (filling.isRunning || filling.problem || !wanted.length || !isLoaded() || !navigator.onLine) {
    return;
  }
  const { key } = session;
  Object.assign(filling, { isRunning: true, done: 0, total: wanted.length });
  let waits = 0;
  for (let i = 0; i < wanted.length;) {
    if (session.key !== key || !key) {
      return; // locked meanwhile
    }
    try {
      const points = await fetchPoints(wanted[i]!, 'years');
      if (session.key !== key) {
        return;
      }
      if (points.length) {
        await saveHistory(wanted[i]!, points);
      } else {
        unknownThere.add(wanted[i]!);
      }
      filling.done = ++i;
    } catch (error) {
      if (session.key !== key) {
        return;
      }
      const code = problemOf(error);
      if (code !== 'busy' || ++waits > MAX_WAITS) {
        filling.problem = textOf(code);
        break;
      }
      await sleep(MINUTE_MS); // another device may be asking too
    }
    onArrival();
  }
  filling.isRunning = false;
  onArrival();
}
export const retryFilling = () => {
  filling.problem = '';
};
