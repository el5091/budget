/* Reads the CSV files brokers offer: the activity (every purchase, sale and dividend, each with its day) or the
   positions (what is held now). Column names differ from broker to broker, so they are found by what they say. */
import { parseCsv } from '../lib/csv.ts';
import { roundCents, roundShares } from '../lib/numbers.ts';
import { parseAmount, parseBankDate } from './bankFile.ts';
import type { Trade, TradeKind } from './types.ts';
import { TICKER_PATTERN } from './validate.ts';

export type FileTrade = Omit<Trade, 'id' | 'acct'> & { name?: string };
export interface FilePosition {
  sym: string;
  name?: string;
  sh: number;
  cost?: number;
}
export interface BrokerFile {
  /** Every line with a day, oldest first; empty when the file only says what is held. */
  trades: FileTrade[];
  positions: FilePosition[];
  options: number;
  /** Deposits, interest, fees and anything else that is not about a stock. */
  others: number;
}

/** Column names, best first. */
const NAMES = {
  date: [/^(activity|trade|run|transaction) date$/, /^date$/, /\bdate\b/],
  symbol: [/^symbol$/, /^ticker/, /^instrument$/, /symbol/],
  code: [/^trans(action)? (code|type)$/, /^action$/, /^activity( type)?$/, /^type$/],
  quantity: [/^quantity/, /^qty/, /^shares$/, /quantity|share balance/],
  price: [/^price/, /^(share|unit) price/],
  amount: [/^(net )?amount/, /^(total|principal) amount/],
  cost: [/^cost basis( total)?( \(.*\))?$/, /^(total cost|cost basis total)/, /^cost basis$/],
  each: [/^average (cost|price)/, /^(cost|price)\/share/, /avg.*(cost|price)/],
  name: [/^(security|investment|fund) (name|description)$/, /^name$/, /^description/],
};
type Columns = Record<keyof typeof NAMES, number>;
const HEADER_SEARCH = 30;

function columnsFrom(header: string[]): Columns | null {
  const names = header.map((name) => name.toLowerCase().replace(/\s+/g, ' ').trim());
  const columnOf = (patterns: RegExp[]) => {
    for (const pattern of patterns) {
      const index = names.findIndex((name) => pattern.test(name));
      if (index >= 0) {
        return index;
      }
    }
    return -1;
  };
  const columns = Object.fromEntries(
    Object.entries(NAMES).map(([key, patterns]) => [key, columnOf(patterns)]),
  ) as Columns;
  return columns.symbol >= 0 && columns.quantity >= 0 ? columns : null;
}

/** Codes used for options, which this app does not follow. */
const OPTION = /^(bto|btc|sto|stc|oexp|oasgn|oexcs|ocash)$|\b(call|put)\b.*\d|\bto (open|close)\b/i;
/** What each broker calls it, checked in this order. */
const KINDS: [RegExp, TradeKind][] = [
  [/^(spl|spr)$|\bsplit\b/i, 'split'],
  [/^acati$|^rec$|transfer.*\bin\b|journaled shares|shares received/i, 'in'],
  [/^acato$|transfer.*\bout\b/i, 'out'],
  [/^reinvest(ment)?( shares)?$|\breinvestment\b|^(you )?(buy|bought)\b/i, 'buy'],
  [/^(you )?(sell|sold)\b/i, 'sell'],
  [/^(c|m)div$|dividend|reinvest dividend/i, 'div'],
];
/** Free shares cost nothing; for shares moved from another broker the price is not known. */
const IS_FREE = /^rec$/i;

const tidySymbol = (text: string) => {
  const symbol = text.toUpperCase().trim().replace(/[/ ]/, '.');
  return TICKER_PATTERN.test(symbol) ? symbol : '';
};
const cellReader = (columns: Columns) => (row: string[], column: keyof Columns) =>
  (row[columns[column]] ?? '').trim();
/** "10S" means ten shares taken away. */
function readQuantity(text: string) {
  const isTaken = /\d\s*S$/i.test(text);
  const quantity = parseAmount(text.replace(/\s*S$/i, ''));
  return quantity === null ? null : isTaken ? -Math.abs(quantity) : quantity;
}
const firstLine = (text: string) =>
  text
    .split(/[\r\n]/)[0]!
    .replace(/\bCUSIP\b.*$/i, '')
    .trim();

function readTrade(row: string[], cell: ReturnType<typeof cellReader>): FileTrade | 'option' | null {
  const code = cell(row, 'code');
  const about = cell(row, 'name');
  if (OPTION.test(code) || OPTION.test(cell(row, 'symbol')) || /\b(call|put)\b.*\$?\d/i.test(about)) {
    return 'option';
  }
  const sym = tidySymbol(cell(row, 'symbol'));
  const d = parseBankDate(cell(row, 'date'), false);
  const k = KINDS.find(([pattern]) => pattern.test(code))?.[1];
  if (!sym || !d || !k) {
    return null;
  }
  const quantity = readQuantity(cell(row, 'quantity')) ?? 0;
  const price = parseAmount(cell(row, 'price'));
  const typed = parseAmount(cell(row, 'amount'));
  const counted = price === null ? null : Math.abs(quantity * price);
  const amount = typed ? Math.abs(typed) : counted;
  const isMoney = k === 'buy' || k === 'sell' || k === 'div';
  const amt = isMoney ? amount : k === 'in' && IS_FREE.test(code) ? 0 : null;
  if ((k !== 'div' && !quantity) || (isMoney && amt === null)) {
    return null;
  }
  const name = firstLine(about);
  return {
    sym,
    d,
    k,
    sh: roundShares(k === 'split' ? quantity : k === 'div' ? 0 : Math.abs(quantity)),
    ...(amt === null ? {} : { amt: roundCents(amt) }),
    key: '',
    ...(name && !/^(cash div|you |dividend)/i.test(name) ? { name } : {}),
  };
}

function readActivity(rows: string[][], columns: Columns): BrokerFile {
  const cell = cellReader(columns);
  const found: FileTrade[] = [];
  let options = 0;
  let others = 0;
  for (const row of rows) {
    const trade = readTrade(row, cell);
    if (trade === 'option') {
      options++;
    } else if (trade) {
      found.push(trade);
    } else if (parseBankDate(cell(row, 'date'), false)) {
      others++;
    }
  }
  // most files start with the newest line; within a day the order matters
  const isNewestFirst = found.length > 1 && found[0]!.d > found.at(-1)!.d;
  const trades = (isNewestFirst ? found.reverse() : found).sort((a, b) => a.d.localeCompare(b.d));
  const seen = new Map<string, number>();
  for (const trade of trades) {
    const line = [trade.d, trade.k, trade.sym, trade.sh, trade.amt ?? ''].join('|');
    const count = seen.get(line) ?? 0;
    seen.set(line, count + 1);
    trade.key = `${line}|${count}`;
  }
  return { trades, positions: [], options, others };
}

function readPositions(rows: string[][], columns: Columns): BrokerFile {
  const cell = cellReader(columns);
  const positions = new Map<string, FilePosition>();
  let options = 0;
  let others = 0;
  for (const row of rows) {
    const about = cell(row, 'name');
    if (/\b(call|put)\b.*\d/i.test(about)) {
      options++;
      continue;
    }
    const sym = tidySymbol(cell(row, 'symbol'));
    const sh = parseAmount(cell(row, 'quantity'));
    if (!sym || !sh || sh < 0) {
      others++;
      continue;
    }
    const each = parseAmount(cell(row, 'each'));
    const cost = parseAmount(cell(row, 'cost')) ?? (each === null ? null : each * sh);
    const name = firstLine(about);
    const before = positions.get(sym);
    const total = before ? (before.cost == null || cost === null ? null : before.cost + cost) : cost;
    positions.set(sym, {
      sym,
      sh: roundShares(sh + (before?.sh ?? 0)),
      ...(name ? { name } : {}),
      ...(total === null ? {} : { cost: roundCents(total) }),
    });
  }
  return { trades: [], positions: [...positions.values()], options, others };
}

/** What a broker's CSV file says, or null if it does not look like one. */
export function readBrokerFile(text: string): BrokerFile | null {
  const lines = parseCsv(text);
  const headerAt = lines.slice(0, HEADER_SEARCH).findIndex((row) => columnsFrom(row));
  if (headerAt < 0) {
    return null;
  }
  const columns = columnsFrom(lines[headerAt]!)!;
  const rows = lines.slice(headerAt + 1);
  const isActivity = columns.code >= 0 && columns.date >= 0;
  return isActivity ? readActivity(rows, columns) : readPositions(rows, columns);
}
