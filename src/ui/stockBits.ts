/* Pieces shared by the Invest page and the page of one stock. */
import { shortDate, toIsoDate } from '../lib/dates.ts';
import { esc } from '../lib/dom.ts';
import { changeHtml } from '../lib/format.ts';
import { isCrypto, shownSymbol } from '../model/assets.ts';
import { previousPrice, quoteFor } from '../model/holdings.ts';
import type { Holding, Quote } from '../model/types.ts';
import { clock } from '../state/clock.ts';

/** Which day a price change is about: the market may have been closed today. */
export function quoteDay(quote: Quote | null | undefined) {
  const day = quote?.t ? toIsoDate(new Date(quote.t * 1000)) : clock.today;
  return day === clock.today ? 'today' : `on ${shortDate(day)}`;
}
/** The day all their changes are about. Crypto never closes, so beside stocks there can be two. */
export function changeDay(holdings: Holding[]) {
  const newest = (list: Holding[]) => {
    const times = list.map((h) => quoteFor(h.sym)?.t ?? 0);
    return quoteDay({ p: 0, pc: 0, t: Math.max(0, ...times) });
  };
  const crypto = holdings.filter((h) => isCrypto(h.sym));
  const stocks = holdings.filter((h) => !isCrypto(h.sym));
  if (crypto.length && stocks.length && newest(crypto) !== newest(stocks)) {
    return 'on the latest day';
  }
  return newest(holdings);
}

/** Labels stand above the columns, or beside each amount where there is no room for columns. */
export const label = (text: string) => `<span class="hl">${text}</span>`;
export function dayChange(quote: Quote | null, shares = 1) {
  if (!quote) {
    return '<span class="mute">No price yet</span>';
  }
  const before = previousPrice(quote);
  return `${changeHtml(shares * (quote.p - before), shares * before)} ${label(quoteDay(quote))}`;
}
/** A ticker that opens its page. */
export const stockButton = (symbol: string) =>
  `<button class="sb" data-stock="${esc(symbol)}"><b>${esc(shownSymbol(symbol))}</b></button>`;
export const factsHtml = (facts: string[]) => facts.map((fact) => `<li>${esc(fact)}</li>`).join('');
