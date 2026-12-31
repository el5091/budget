/* Stock names for the suggestions while adding a stock. */
import { TICKER_PATTERN } from './validate.ts';

/** A ticker symbol and the name that goes with it. */
export interface StockName {
  s: string;
  n: string;
}
const MAX_SHOWN = 8;
const MIN_TYPED = 2;

/** Things people know by another name than the company's, which a search by company name misses. */
const BRANDS: [words: string, ...stocks: [symbol: string, name: string][]][] = [
  ['google youtube gmail', ['GOOGL', 'Alphabet (Google), class A'], ['GOOG', 'Alphabet (Google), class C']],
  ['facebook instagram whatsapp', ['META', 'Meta Platforms (Facebook)']],
  ['iphone ipad', ['AAPL', 'Apple']],
  ['windows xbox linkedin github', ['MSFT', 'Microsoft']],
  ['aws whole foods', ['AMZN', 'Amazon']],
  ['snapchat', ['SNAP', 'Snap (Snapchat)']],
  ['square cash app', ['XYZ', 'Block (Square, Cash App)']],
  ['venmo', ['PYPL', 'PayPal (Venmo)']],
  ['kfc taco bell pizza hut', ['YUM', 'Yum! Brands (KFC, Taco Bell, Pizza Hut)']],
  ['burger king popeyes tim hortons', ['QSR', 'Restaurant Brands (Burger King, Popeyes)']],
  ['olive garden longhorn', ['DRI', 'Darden Restaurants (Olive Garden)']],
  ['tj maxx marshalls homegoods', ['TJX', 'TJX (TJ Maxx, Marshalls)']],
  ['geico', ['BRK.B', 'Berkshire Hathaway, class B']],
  ['coke', ['KO', 'Coca-Cola']],
  [
    's&p 500 sp500',
    ['VOO', 'Vanguard S&P 500 ETF'],
    ['SPY', 'SPDR S&P 500 ETF'],
    ['IVV', 'iShares S&P 500 ETF'],
  ],
  ['nasdaq 100', ['QQQ', 'Invesco QQQ (Nasdaq 100)']],
  ['bitcoin btc crypto', ['BTC-USD', 'Bitcoin']],
  ['ethereum ether eth crypto', ['ETH-USD', 'Ethereum']],
  ['solana sol crypto', ['SOL-USD', 'Solana']],
  ['xrp ripple crypto', ['XRP-USD', 'XRP']],
  ['dogecoin doge crypto', ['DOGE-USD', 'Dogecoin']],
  ['cardano ada', ['ADA-USD', 'Cardano']],
  ['litecoin ltc', ['LTC-USD', 'Litecoin']],
  ['chainlink', ['LINK-USD', 'Chainlink']],
  ['avalanche avax', ['AVAX-USD', 'Avalanche']],
  ['shiba inu shib', ['SHIB-USD', 'Shiba Inu']],
  ['total stock market', ['VTI', 'Vanguard Total Stock Market ETF']],
];
/** At the start of a word, so "bell" finds Taco Bell but "oogle" finds nothing. */
const startsWord = (words: string, typed: string) => ` ${words.toLowerCase()}`.includes(` ${typed}`);
const tidy = (typed: string) => typed.trim().toLowerCase();

export function brandMatches(typed: string): StockName[] {
  const text = tidy(typed);
  if (text.length < MIN_TYPED) {
    return [];
  }
  return BRANDS.filter(([words]) => startsWord(words, text)).flatMap(([, ...stocks]) =>
    stocks.map(([s, n]) => ({ s, n })),
  );
}

const BRAND_NAMES = new Map(BRANDS.flatMap(([, ...stocks]) => stocks));
export const brandName = (symbol: string) => BRAND_NAMES.get(symbol);
/** The name in a search's answer that belongs to exactly this ticker. */
export const nameIn = (found: unknown, symbol: string) =>
  mergeStocks(symbol, [], found).find((stock) => stock.s === symbol)?.n;

const KEEP_CAPITALS = /^(etf|etn|reit|adr|usa|us|llc|plc|lp|nv|sa|ag|ii|iii|iv|spdr|s&p)$/i;
/** Exchanges write names in capitals. */
export const readableName = (name: string) =>
  name === name.toUpperCase()
    ? name.replace(/[^\s-]+/g, (word) =>
        KEEP_CAPITALS.test(word) ? word : word.charAt(0) + word.slice(1).toLowerCase(),
      )
    : name;

const isStockName = (item: unknown): item is StockName => {
  const { s, n } = (item ?? {}) as Partial<StockName>;
  return typeof s === 'string' && TICKER_PATTERN.test(s) && typeof n === 'string' && !!n;
};
/** What to offer: the exact ticker first, then brands, then what the server found. */
export function mergeStocks(typed: string, brands: StockName[], found: unknown): StockName[] {
  const all = new Map(brands.map((stock) => [stock.s, stock]));
  for (const { s, n } of Array.isArray(found) ? found.filter(isStockName) : []) {
    if (!all.has(s)) {
      all.set(s, { s, n: readableName(n) });
    }
  }
  const isExact = ({ s }: StockName) => Number(s.toLowerCase() === tidy(typed));
  return [...all.values()].sort((a, b) => isExact(b) - isExact(a)).slice(0, MAX_SHOWN);
}
/** The earlier answers that fit what is typed now, to show until the new ones arrive. */
export const stillMatching = (typed: string, stocks: StockName[]) =>
  stocks.filter(({ s, n }) => s.toLowerCase().startsWith(tidy(typed)) || startsWord(n, tidy(typed)));
export const isWorthSearching = (typed: string) => typed.trim().length >= MIN_TYPED;
