/* Things worth knowing about what is held, in plain words. They say what is, never what to do: this is not advice. */
import { addDays, shortDate, yearOf } from '../lib/dates.ts';
import { money } from '../lib/format.ts';
import { groupBy, roundShares, sumBy } from '../lib/numbers.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { SP500_FUNDS, amountHeld, isCrypto, isFund, shownSymbol } from './assets.ts';
import { holdingValue, previousPrice, quoteFor } from './holdings.ts';
import { longTermFrom, lotsOf, undatedShares } from './lots.ts';
import type { Holding, IsoDate, StockFacts } from './types.ts';

const LARGE_PART = 0.25;
const SOON_DAYS = 60;
export const BIG_MOVE = 0.03;

const dayWithYear = (day: IsoDate) =>
  yearOf(day) === yearOf(clock.today) ? shortDate(day) : `${shortDate(day)}, ${yearOf(day)}`;
const listNames = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join('');

/** Dividends of one stock, or of all; since a day if given. */
export const dividends = (symbol?: string, since = '') =>
  sumBy(
    records.trade.filter((t) => t.k === 'div' && t.d >= since && (!symbol || t.sym === symbol)),
    (t) => t.amt ?? 0,
  );

/** The next shares that will have been held for more than a year. */
function nextLongTerm(owned: Holding[]) {
  const coming = owned
    .flatMap((h) => lotsOf(h).map((lot) => ({ sym: h.sym, sh: lot.sh, from: longTermFrom(lot.d) })))
    .filter(({ from }) => from > clock.today && from <= addDays(clock.today, SOON_DAYS))
    .sort((a, b) => a.from.localeCompare(b.from));
  const first = coming[0];
  if (!first) {
    return '';
  }
  const shares = roundShares(
    sumBy(
      coming.filter((c) => c.sym === first.sym && c.from === first.from),
      (c) => c.sh,
    ),
  );
  return `${amountHeld(first.sym, shares)}${isCrypto(first.sym) ? '' : ` of ${first.sym}`} will have been yours for more than a year on ${dayWithYear(first.from)}. In a normal account, US tax on a gain is usually lower from then on.`;
}

export function portfolioFacts(owned: Holding[]): string[] {
  const total = sumBy(owned, holdingValue);
  const bySymbol = groupBy(owned, (h) => h.sym).map(([symbol, list]) => ({
    symbol,
    isFund: isFund(list[0]!),
    value: sumBy(list, holdingValue),
    cost: list.every((h) => h.cost != null) ? sumBy(list, (h) => h.cost!) : 0,
  }));
  const facts: string[] = [];
  const [largest] = bySymbol.filter((s) => !s.isFund).sort((a, b) => b.value - a.value);
  if (largest && bySymbol.length > 1 && largest.value / total >= LARGE_PART) {
    const percent = Math.round((largest.value / total) * 100);
    facts.push(
      `${shownSymbol(largest.symbol)} alone is ${percent}% of what you own here, so a 10% move in it changes the total by about ${(percent / 10).toFixed(1)}%.`,
    );
  }
  const same = bySymbol.filter((s) => SP500_FUNDS.includes(s.symbol)).map((s) => s.symbol);
  if (same.length > 1) {
    facts.push(`${listNames(same)} follow the same 500 companies, so they rise and fall together.`);
  }
  facts.push(nextLongTerm(owned));
  const known = bySymbol.filter((s) => s.cost > 0).map((s) => ({ ...s, rise: s.value / s.cost - 1 }));
  if (known.length > 1) {
    const sorted = known.sort((a, b) => b.rise - a.rise);
    const percent = (rise: number) => `${rise < 0 ? 'down' : 'up'} ${Math.abs(rise * 100).toFixed(0)}%`;
    const [best, worst] = [sorted[0]!, sorted.at(-1)!];
    facts.push(
      `Since you bought, ${shownSymbol(best.symbol)} did best (${percent(best.rise)}) and ${shownSymbol(worst.symbol)} least well (${percent(worst.rise)}).`,
    );
  }
  const undated = owned.filter((h) => undatedShares(h) > 0).length;
  if (undated && undated < owned.length) {
    facts.push(`${undated} of ${owned.length} have shares without a purchase day. Tap one to add it.`);
  }
  return facts.filter(Boolean);
}

/** One a day, in turn. */
const TIDBITS = [
  'A stock that falls 50% has to double to get back to where it was.',
  'The rule of 72: divide 72 by a yearly return to see about how many years it takes to double. At 8%, about 9.',
  'The S&P 500 is weighted by size, so its largest few companies move it far more than the smallest hundred.',
  'US markets are open from 9:30 to 4:00 New York time, Monday to Friday. Crypto never closes.',
  'On the day a stock starts trading without its dividend, its price usually opens lower by about that much.',
  'A fund that costs 0.03% a year takes $3 a year out of every $10,000. One that costs 1% takes $100.',
  'Some tickers are jokes: Harley-Davidson is HOG, Southwest Airlines is LUV, and Sotheby’s was BID.',
  'A stock split changes how many shares you have, not what they are worth together.',
  'A share price says little about size. What a company is worth is its price times all of its shares.',
  'Selling at a loss and buying the same stock back within 30 days is a wash sale: in the US that loss cannot be used on your taxes yet.',
  'The first US index fund for everyday investors opened in 1976. Some called it “Bogle’s Folly”.',
  'Money in a Roth account grows without tax on the gains, if the rules for taking it out are met.',
];
export const tidbitFor = (day: IsoDate) =>
  TIDBITS[Math.floor(Date.parse(day) / 86_400_000) % TIDBITS.length]!;

/** About one stock. */
export function stockFacts(symbol: string, held: Holding[], facts: StockFacts): string[] {
  const quote = quoteFor(symbol);
  const lines: string[] = [];
  if (quote && facts.high && facts.low && facts.high > facts.low) {
    const place = Math.round(((quote.p - facts.low) / (facts.high - facts.low)) * 100);
    const where =
      place >= 95
        ? 'at or near its highest'
        : place <= 5
          ? 'at or near its lowest'
          : `${place}% of the way up from its lowest to its highest`;
    lines.push(
      `Over the past year it traded between ${money(facts.low)} and ${money(facts.high)}. It is now ${where}.`,
    );
  }
  if (facts.pe && facts.pe > 0) {
    lines.push(
      `Its price is ${facts.pe.toFixed(1)} times what it earned per share in the past year (P/E). A higher number means people expect more growth.`,
    );
  }
  if (facts.yield && facts.yield > 0) {
    lines.push(`It pays dividends of about ${facts.yield.toFixed(2)}% of its price a year.`);
  }
  if (facts.beta != null && facts.beta > 0) {
    const than = facts.beta > 1.15 ? 'more than' : facts.beta < 0.85 ? 'less than' : 'about as much as';
    lines.push(`It tends to move ${than} the whole market (beta ${facts.beta.toFixed(2)}).`);
  }
  if (isFund({ sym: symbol, ...(held[0]?.name ? { name: held[0].name } : {}) })) {
    lines.push('This is a fund: one share holds a small piece of many companies.');
  }
  if (isCrypto(symbol)) {
    lines.push(
      'Crypto trades day and night, and its price can change a lot within hours. “Today” here means the last 24 hours.',
    );
  }
  const lots = held.flatMap(lotsOf);
  const long = roundShares(
    sumBy(
      lots.filter((lot) => longTermFrom(lot.d) <= clock.today),
      (lot) => lot.sh,
    ),
  );
  const all = roundShares(sumBy(held, (h) => h.sh));
  if (lots.length && all) {
    lines.push(
      long
        ? `You have held ${amountHeld(symbol, long)} for more than a year${long < all ? ` out of ${amountHeld(symbol, all)}` : ''}.`
        : nextLongTerm(held),
    );
  }
  return lines.filter(Boolean);
}

/** What moved most today, up or down, largest first. */
export function bigMoves(holdings: Holding[], most: number) {
  return groupBy(holdings, (h) => h.sym)
    .map(([symbol]) => {
      const quote = quoteFor(symbol);
      return { symbol, move: quote ? quote.p / previousPrice(quote) - 1 : 0 };
    })
    .filter(({ move }) => Math.abs(move) >= BIG_MOVE)
    .sort((a, b) => Math.abs(b.move) - Math.abs(a.move))
    .slice(0, most);
}
