import { withTimeout } from '../lib/async.ts';
import { shortDate, toIsoDate } from '../lib/dates.ts';
import { roundCents, roundPrice } from '../lib/numbers.ts';
import { holdingGain, holdingValue, latestPrices, ownedHoldings } from '../model/holdings.ts';
import { clock } from '../state/clock.ts';
import { isLoaded } from '../state/loadRecords.ts';
import { records, saveRecord } from '../state/records.ts';
import { session } from '../state/session.ts';
import { drawInvestments } from '../ui/investments.ts';

export const prices = { busy: false, lastTry: 0, error: '', notFound: [] };

export const PRICE_ERRORS = {
  setup:
    'Automatic prices are not set up yet, so these are the last ones saved. You can type prices in: tap a stock.',
  key: 'The price key is missing or was not accepted. Check FINNHUB_KEY in Supabase.',
  busy: 'Too many lookups in the last minute. Try again in a minute.',
  down: 'The price service is not answering. Showing the last prices.',
  net: 'Could not reach the price service. Showing the last prices.',
};

export async function fetchQuotes(syms) {
  const r = await withTimeout(session.remote.prices(syms), 20000),
    q = {};
  for (const s of syms) {
    const x = r && r.q && Object.hasOwn(r.q, s) ? r.q[s] : null;
    if (x && +x.p > 0 && isFinite(x.p))
      q[s] = { p: roundPrice(x.p), pc: roundPrice(+x.pc > 0 ? x.pc : x.p), t: +x.t || 0 };
  }
  return q;
}

/* a browser can't see the reply of a function that isn't there, only that the call failed; if no price ever came, it was never set up */
export const priceErrorCode = (e) =>
  e.code === 'net' && navigator.onLine && !(latestPrices() || {}).at
    ? 'setup'
    : PRICE_ERRORS[e.code]
      ? e.code
      : 'net';

export const saveQuotes = (q, at) =>
  saveRecord('mkt', {
    id: 'last',
    at: at || (latestPrices() || {}).at || 0,
    q: { ...(latestPrices() || {}).q, ...q },
  });

export async function refreshPrices(force) {
  const syms = [...new Set(records.hold.filter((h) => h.watch || h.sh > 0).map((h) => h.sym))].sort();
  if (
    !session.key ||
    !isLoaded() ||
    prices.busy ||
    !syms.length ||
    !session.remote ||
    !session.remote.prices ||
    document.visibilityState !== 'visible'
  )
    return;
  if (!force && Math.abs(Date.now() - Math.max((latestPrices() || {}).at || 0, prices.lastTry)) < 9e5) return; // every 15 minutes at most
  prices.busy = true;
  prices.lastTry = Date.now();
  drawInvestments();
  try {
    const q = await fetchQuotes(syms);
    if (!session.key) return;
    prices.error = '';
    prices.notFound = syms.filter((s) => !q[s]);
    await saveQuotes(q, Date.now());
  } catch (e) {
    prices.error = PRICE_ERRORS[priceErrorCode(e)];
  } finally {
    prices.busy = false;
    if (session.key) drawInvestments();
  }
}

export function saveDailySnapshot() {
  if (!session.key || !isLoaded()) return;
  const id = 'd' + clock.today.replace(/-/g, ''),
    was = records.mkt.find((x) => x.id === id),
    H = ownedHoldings();
  if (!was && !H.length) return;
  const a = {};
  for (const h of H) if (h.acct) a[h.acct] = roundCents((a[h.acct] || 0) + holdingValue(h) - (+h.off || 0));
  const n = {
      id,
      d: clock.today,
      v: roundCents(H.reduce((s, h) => s + holdingValue(h), 0)),
      g: roundCents(H.reduce((s, h) => s + holdingGain(h), 0)),
      a,
    },
    f = (o) => JSON.stringify([o.v, o.g, Object.entries(o.a).sort()]);
  if (!was || f(was) !== f(n)) saveRecord('mkt', n);
}

export function quoteDay(q) {
  const d = q && q.t ? toIsoDate(new Date(q.t * 1000)) : clock.today;
  return d === clock.today ? 'today' : 'on ' + shortDate(d);
}
