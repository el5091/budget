/* Reads the CSV files banks offer for download. Each bank names and orders its columns its own way, and some
   write spending as a negative number, some as a positive one, some in a column of its own. */
import { parseCsv } from '../lib/csv.ts';
import { MONTHS, isIsoDate } from '../lib/dates.ts';
import { roundCents, sumBy } from '../lib/numbers.ts';
import type { IsoDate } from './types.ts';

export interface BankRow {
  date: IsoDate;
  desc: string;
  /** The bank's own category, if it has one. */
  kind: string;
  /** What the bank calls it, such as Sale, Return or Payment; '' if it does not say. */
  type: string;
  amount: number;
}
export interface BankFile {
  rows: BankRow[];
  /** True if a negative amount surely means money going out. */
  isSignKnown: boolean;
  /** The bank's balance after the newest row. */
  balance: { amount: number; date: IsoDate } | null;
  /** Lines that look like entries but could not be read. */
  unreadable: number;
}

/** Column names, best first. */
const NAMES = {
  date: [/^trans(action)?\.? ?date$/, /^date$/, /^(post|clear)(ed|ing)? ?date$/, /\bdate\b/],
  desc: [
    /^(transaction )?description$/,
    /description/,
    /^payee/,
    /^merchant/,
    /^name$/,
    /^memo$/,
    /^details$/,
  ],
  amount: [/^(transaction )?amount/, /\bamount$/],
  debit: [/^debits?( amount)?$/, /^withdrawals?/, /^(money|paid) out/],
  credit: [/^credits?( amount)?$/, /^deposits?/, /^(money|paid) in/],
  balance: [/^(running )?bal(ance|\.)?/, /\bbalance$/],
  kind: [/^category$/],
  type: [/^(transaction )?type$/],
  status: [/^status$/],
};
type Columns = Record<keyof typeof NAMES, number>;
const HEADER_SEARCH = 30;

const AMOUNT = /^[-+−(]?\s*\$?\s*[-+−]?(?:\d[\d,]*\.?\d*|\.\d+)\s*\)?\s*-?\s*(?:cr|dr)?$/i;
/** 1,234.56 · (12.00) · −12 · 12.00- · 12.00 DR; null if it is not an amount. */
export function parseAmount(text: string): number | null {
  if (!AMOUNT.test(text)) {
    return null;
  }
  const size = Number(text.replace(/[^\d.]/g, ''));
  return /[-−(]|dr$/i.test(text) ? -size : size;
}

const padTwo = (text: string) => text.padStart(2, '0');
export function parseBankDate(text: string, isDayFirst: boolean): IsoDate | null {
  let parts = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/)?.slice(1);
  if (!parts) {
    const [, a, b, year] = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d\d)\b/) ?? [];
    if (a && b && year) {
      parts = [year.length === 2 ? `20${year}` : year, ...(isDayFirst ? [b, a] : [a, b])];
    }
  }
  if (!parts) {
    const [, name, day, year] = text.match(/^([a-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})\b/i) ?? [];
    const month = MONTHS.findIndex((m) => m.toLowerCase() === name?.toLowerCase()) + 1;
    parts = month && day && year ? [year, String(month), day] : undefined;
  }
  const date = parts ? `${parts[0]}-${padTwo(parts[1]!)}-${padTwo(parts[2]!)}` : '';
  return isIsoDate(date) ? date : null;
}
const looksLikeDate = (text: string) => !!(parseBankDate(text, false) ?? parseBankDate(text, true));

function columnsFromHeader(header: string[]): Columns | null {
  const names = header.map((name) => name.toLowerCase().replace(/\s+/g, ' '));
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
  const hasAmount = columns.amount >= 0 || columns.debit >= 0;
  return columns.date >= 0 && columns.desc >= 0 && hasAmount ? columns : null;
}
/** Some banks leave the column names out: goes by what the cells look like. */
function columnsFromCells(rows: string[][]): Columns | null {
  const first = rows.find((row) => row.some(looksLikeDate) && row.some((c) => parseAmount(c) !== null));
  if (!first) {
    return null;
  }
  const lengthOf = (column: number) => sumBy(rows, (row) => row[column]?.length ?? 0);
  const isText = (cell: string) => !!cell && !looksLikeDate(cell) && parseAmount(cell) === null;
  const texts = first.map((cell, i) => (isText(cell) ? i : -1)).filter((i) => i >= 0);
  const desc = texts.sort((a, b) => lengthOf(b) - lengthOf(a))[0];
  if (desc === undefined) {
    return null;
  }
  const date = first.findIndex(looksLikeDate);
  const amount = first.findIndex((cell) => parseAmount(cell) !== null);
  return { date, desc, amount, debit: -1, credit: -1, balance: -1, kind: -1, type: -1, status: -1 };
}

/** A column that only says debit or credit, for files where every amount is positive. */
function directionColumn(rows: string[][]) {
  const isDirection = (cell: string | undefined) =>
    /^(debit|credit|dr|cr|withdrawal|deposit)$/i.test(cell ?? '');
  return (rows[0] ?? []).findIndex((_, i) => rows.every((row) => isDirection(row[i])));
}

/** The transactions in a bank's CSV file, or null if it does not look like one. */
export function readBankFile(text: string): BankFile | null {
  const lines = parseCsv(text);
  const headerAt = lines.slice(0, HEADER_SEARCH).findIndex((row) => columnsFromHeader(row));
  const columns = headerAt >= 0 ? columnsFromHeader(lines[headerAt]!) : columnsFromCells(lines);
  if (!columns) {
    return null;
  }
  const cell = (row: string[], column: keyof Columns) => row[columns[column]] ?? '';
  const isDayFirst = lines.some((row) => Number(cell(row, 'date').match(/^(\d{1,2})[-/.]\d/)?.[1]) > 12);
  const hasTwoColumns = columns.debit >= 0;

  /** Null if there is an amount but it cannot be read; 0 if there is none. */
  function amountIn(row: string[]) {
    const read = (column: keyof Columns) => (cell(row, column) ? parseAmount(cell(row, column)) : 0);
    if (!hasTwoColumns) {
      return read('amount');
    }
    const debit = read('debit');
    const credit = read('credit');
    return debit === null || credit === null ? null : Math.abs(credit) - Math.abs(debit);
  }

  const kept: { row: string[]; entry: BankRow }[] = [];
  let unreadable = 0;
  for (const row of lines.slice(headerAt + 1)) {
    const date = parseBankDate(cell(row, 'date'), isDayFirst);
    const amount = amountIn(row);
    if (!date || amount === null) {
      unreadable++;
    } else if (amount && !/^pending$/i.test(cell(row, 'status'))) {
      const desc = cell(row, 'desc') || 'No description';
      const entry = { date, desc, kind: cell(row, 'kind'), type: cell(row, 'type') };
      kept.push({ row, entry: { ...entry, amount: roundCents(amount) } });
    }
  }
  if (!kept.length) {
    return null;
  }

  const isAllPositive = kept.every(({ entry }) => entry.amount > 0);
  const direction = hasTwoColumns || !isAllPositive ? -1 : directionColumn(kept.map((k) => k.row));
  if (direction >= 0) {
    for (const { row, entry } of kept) {
      entry.amount *= /^(d(ebit|r)|withdrawal)$/i.test(row[direction]!) ? -1 : 1;
    }
  }

  const rows = kept.map((k) => k.entry);
  const isNewestFirst = rows[0]!.date > rows.at(-1)!.date;
  const newest = isNewestFirst ? kept[0]! : kept.at(-1)!;
  const balance = parseAmount(cell(newest.row, 'balance'));
  return {
    rows,
    isSignKnown: hasTwoColumns || direction >= 0,
    balance: balance === null ? null : { amount: balance, date: newest.entry.date },
    unreadable,
  };
}

const PAID_IN = /payment|autopay|thank you|refund|credit|\breturn\b/i;
/** Whether spending is written as a positive number. Card files often do that, and are mostly purchases. */
export function isSpendingPositive({ rows, isSignKnown }: BankFile, isCard: boolean) {
  if (isSignKnown) {
    return false;
  }
  if (!isCard) {
    return rows.every((r) => r.amount > 0);
  }
  return sumBy(rows, (r) => Math.sign(r.amount) * (PAID_IN.test(`${r.desc} ${r.type}`) ? -1 : 1)) > 0;
}
