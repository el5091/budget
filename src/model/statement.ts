/* Reads the transactions on a bank or card statement. Every bank lays its statements out differently, so
   this goes by what they share: a line starts with a date and has an amount, headings and column names say
   which way the money went, and the balances at the start and end show whether everything was found. */
import { addDays, isIsoDate, toIsoDate, yearOf } from '../lib/dates.ts';
import { roundCents, sumBy } from '../lib/numbers.ts';
import type { BankFile, BankRow } from './bankFile.ts';
import { amountsOn, dateAt } from './statementLines.ts';
import type { Line, Money, PartialDate, Word } from './statementLines.ts';
import type { IsoDate } from './types.ts';

export interface Statement extends BankFile {
  /** What the rows are off by, compared with the statement's own balances; null if it shows none. */
  difference: number | null;
  /** More than one account on the statement. */
  isCombined: boolean;
}

type Way = 'in' | 'out';
type Role = Way | 'amount' | 'balance' | 'kind' | 'number';
interface Column {
  role: Role;
  x: number;
  right: number;
}
/** Which part of the statement a line is in; "other" lists something else than transactions. */
type Section = Way | 'checks' | 'other' | null;

interface Found {
  date: PartialDate;
  desc: string;
  more: string[];
  kind: string;
  money: Money | null;
  /** Which way the money went, by its column or the heading above it. */
  column: Way | null;
  section: Way | null;
  balance: number | null;
  descX: number;
}

/* ---------- headings and column names ---------- */

const ROLES: [Role, RegExp][] = [
  ['in', /^(deposits?|additions|credits?)\b/i],
  ['out', /^(withdrawals?|subtractions|debits?|charges)\b/i],
  ['amount', /^amount\b/i],
  ['balance', /^balance\b/i],
  ['kind', /^category\b/i],
  ['number', /^(reference|ref|account|number|no)\b/i],
];
const isMoneyColumn = (c: Column) => c.role !== 'kind' && c.role !== 'number';
const isAmountColumn = (c: Column) => isMoneyColumn(c) && c.role !== 'balance';
const LONGEST_HEADER = 16;

function columnsIn(words: Word[], height: number): Column[] {
  const columns: Column[] = [];
  for (const word of words) {
    const role = ROLES.find(([, name]) => name.test(word.text))?.[0];
    if (!role) {
      continue;
    }
    const last = columns.at(-1);
    const isOneName = last && word.x - last.right < height;
    if (isOneName && (last.role === 'in' || last.role === 'out') && role === 'amount') {
      last.right = word.right; // "Debit amount"
    } else {
      columns.push({ role, x: word.x, right: word.right });
    }
  }
  return columns;
}
/** The columns named on this line, or null if it is not the top of a table. */
function headerAt(lines: Line[], index: number): Column[] | null {
  const line = lines[index]!;
  const isHeader =
    line.words.length <= LONGEST_HEADER &&
    line.words.some((w) => /^dates?\b/i.test(w.text)) &&
    !line.words.some((_, i) => dateAt(line.words, i)) &&
    !amountsOn(line).length;
  if (!isHeader) {
    return null;
  }
  const columns = columnsIn(line.words, line.height);
  if (columns.some(isAmountColumn)) {
    return columns;
  }
  // names over two lines
  const near = [lines[index - 1], lines[index + 1]].filter(
    (other) =>
      other?.page === line.page &&
      Math.abs(other.y - line.y) < 2 * line.height &&
      other.words.length <= LONGEST_HEADER &&
      !amountsOn(other).length &&
      !dateAt(other.words, 0),
  );
  const wide = near.flatMap((other) =>
    columnsIn(other!.words, line.height).filter((c) => c.x > line.words[0]!.right),
  );
  return wide.some(isAmountColumn) ? [...columns, ...wide] : null;
}

const LONGEST_HEADING = 10;
const OTHER_LIST =
  /daily .*balance|balance (summary|by date)|interest (charge )?calculation|year-to-date|rewards|overdraft/i;
const MONEY_IN = /\b(deposits?|additions|credits?|refunds?|returns?|interest (paid|earned))\b/i;
const MONEY_OUT =
  /\b(withdrawals?|purchases?|debits?|subtractions|fees?|interest charged|charges|cash advances?|checks)\b/i;
/** What a heading says about the lines under it; undefined if this is not a heading. */
function sectionOf({ text, words }: Line, isCard: boolean): Section | undefined {
  if (words.length > LONGEST_HEADING || /[.!?]$/.test(text) || !/^["(*]?[A-Z]/.test(text)) {
    return undefined;
  }
  if (OTHER_LIST.test(text)) {
    return 'other';
  }
  if (/^checks?( paid| cleared)?\b/i.test(text) && !/checking/i.test(text)) {
    return 'checks';
  }
  const name = text.replace(/\b(credit|debit|atm|check) ?cards?\b/gi, 'card');
  const isPayment = /\bpayments?\b/i.test(name);
  const isIn = MONEY_IN.test(name) || (isPayment && isCard);
  const isOut = MONEY_OUT.test(name) || (isPayment && !isCard);
  if (isIn && isOut) {
    // "Payments and credits" on a card is money in; "Deposits and withdrawals" says nothing
    return isPayment && !isCard && !MONEY_OUT.test(name) ? 'in' : null;
  }
  if (isIn || isOut) {
    return isIn ? 'in' : 'out';
  }
  return /\b(transactions?|activity|account detail)\b/i.test(name) ? null : undefined;
}

const CARD_WORDS = [
  /minimum payment/i,
  /new balance/i,
  /payment due/i,
  /credit (limit|line)/i,
  /cash advance/i,
];
const isCardStatement = (text: string) => CARD_WORDS.filter((word) => word.test(text)).length >= 2;

/* ---------- the statement's own dates and balances ---------- */

function toDate({ year, month, day }: PartialDate, latest: IsoDate): IsoDate | null {
  const inYear = (y: number) => {
    const date = `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return isIsoDate(date) ? date : null;
  };
  if (year) {
    return inYear(year);
  }
  // no year on the line: the last such day before the statement closed
  const last = Number(yearOf(latest));
  const date = inYear(last);
  return date && date <= addDays(latest, 7) ? date : inYear(last - 1);
}

const CLOSING = /\b(clos(ing|es)|statement (date|end\w*)|ending|period|through)\b/i;
/** The day the statement was made up to. */
function closingDate(lines: Line[]): IsoDate | null {
  let named: IsoDate | null = null;
  for (const { words, text } of lines) {
    let previous: { end: number } | null = null;
    for (let i = 0; i < words.length; i++) {
      const found = dateAt(words, i);
      if (!found) {
        continue;
      }
      const between: string = previous
        ? words
            .slice(previous.end, i)
            .map((w) => w.text)
            .join(' ')
        : '';
      const date = found.year ? toDate(found, '') : null;
      if (date && previous && /^(-|to|through|thru)$/i.test(between)) {
        return date;
      }
      if (date && CLOSING.test(text)) {
        named ??= date;
      }
      previous = { end: i + found.length };
      i += found.length - 1;
    }
  }
  return named;
}

const START = /\b(beginning|previous|opening|starting|prior|last)( \w+)? balance\b/i;
const END = /\b(ending|new|closing)( \w+)? balance\b(?! transfer)/i;
const signed = ({ size, mark }: Money) => (mark === '-' || mark === 'DR' ? -size : size);
/** The amounts next to or right under a label such as "New balance". */
function balancesNamed(label: RegExp, lines: Line[]): number[] {
  const found: number[] = [];
  lines.forEach((line, index) => {
    const match = line.text.match(label);
    if (!match) {
      return;
    }
    const from = line.text.slice(0, match.index).split(' ').length - 1;
    const beside = amountsOn(line).find((m) => m.start > from);
    if (beside) {
      found.push(signed(beside));
      return;
    }
    const { x } = line.words[from]!;
    const { right } = line.words[from + match[0].split(' ').length - 1]!;
    const under = lines
      .slice(index + 1, index + 4)
      .filter((l) => l.page === line.page && l.y - line.y < 4 * line.height)
      .flatMap(amountsOn)
      .find((m) => m.x < right + 10 && m.right > x - 10);
    if (under) {
      found.push(signed(under));
    }
  });
  return [...new Set(found)];
}

/* ---------- the transactions ---------- */

const NOT_A_ROW =
  /^((beginning|ending|previous|opening|closing|new|starting) (\w+ )?balance|balance (forward|brought)|total\b)/i;
const EXCHANGE_RATE = /\bexch(an)?ge? ra?te\b/i;
/** How far an amount may be from the name of its column. */
const COLUMN_REACH = 60;
const LONGEST_WRAP = 2;

const distance = (a: Column | Money, b: Column | Money) =>
  Math.min(Math.abs(a.right - b.right), Math.abs(a.x - b.x), Math.abs(a.x + a.right - b.x - b.right) / 2);

/** Which of the amounts on a line is the transaction's, and which the balance after it. */
function sortAmounts(amounts: Money[], columns: Column[]) {
  const moneyColumns = columns.filter(isMoneyColumn);
  if (!moneyColumns.length) {
    return { first: amounts[0], money: amounts[0] ?? null, column: null, balance: amounts[1] ?? null };
  }
  const placed = amounts.flatMap((money) => {
    const [nearest] = moneyColumns
      .map((column) => ({ column, away: distance(column, money) }))
      .sort((a, b) => a.away - b.away);
    return nearest!.away <= COLUMN_REACH ? [{ money, ...nearest! }] : [];
  });
  const own = placed.filter((p) => p.column.role !== 'balance');
  // banks with two columns may write 0.00 in the other one
  const chosen = own.find((p) => p.money.size) ?? own[0];
  const role = chosen?.column.role;
  return {
    /** Where the description ends. */
    first: placed[0]?.money,
    money: chosen?.money ?? null,
    column: role === 'in' || role === 'out' ? role : null,
    balance: placed.find((p) => p.column.role === 'balance')?.money ?? null,
  };
}

/** Checks are often listed side by side: number, date, amount. */
function checksOn(line: Line): Found[] {
  let from = 0;
  return amountsOn(line).flatMap((money) => {
    const words = line.words.slice(from, money.start);
    from = money.end;
    const at = words.findIndex((_, i) => dateAt(words, i));
    const date = at >= 0 ? dateAt(words, at) : null;
    const rest = date ? words.toSpliced(at, date.length) : words;
    const number = rest.find((w) => /^#?\d{2,8}[*^]?$/.test(w.text))?.text.replace(/\D/g, '');
    const isCheck = date && number && !rest.some((w) => /[a-z]{2}/i.test(w.text));
    return isCheck
      ? [
          {
            date,
            desc: `Check ${number}`,
            more: [],
            kind: '',
            money,
            column: null,
            section: 'out' as const,
            balance: null,
            descX: Infinity,
          },
        ]
      : [];
  });
}

function findRows(lines: Line[], isCard: boolean) {
  const rows: Found[] = [];
  let unreadable = 0;
  let columns: Column[] = [];
  let section: Section = null;
  let dateX: number | null = null;
  /** The transaction whose text may go on in the next line. */
  let last: { row: Found; line: Line } | null = null;

  const finish = () => {
    if (last && !last.row.money) {
      rows.splice(rows.indexOf(last.row), 1);
      unreadable++;
    }
    last = null;
  };
  /** The words of a transaction, without the ones in columns of their own. */
  function describe(words: Word[]) {
    const kindX = columns.find((c) => c.role === 'kind')?.x ?? Infinity;
    const numbers = columns.filter((c) => c.role === 'number');
    const isNumber = (w: Word) =>
      /\d/.test(w.text) && numbers.some((c) => w.x < c.right + 10 && w.right > c.x - 10);
    const text = (list: Word[]) => list.map((w) => w.text).join(' ');
    return {
      desc: text(words.filter((w) => w.x < kindX - 4 && !isNumber(w))),
      kind: text(words.filter((w) => w.x >= kindX - 4)),
    };
  }
  /** Adds the next line of a transaction that takes up more than one. */
  function wrap(line: Line) {
    if (!last) {
      return false;
    }
    const { row, line: above } = last;
    const isUnder =
      line.page === above.page &&
      line.y - above.y < 1.9 * above.height &&
      line.words[0]!.x > row.descX - 6 &&
      line.words[0]!.x < row.descX + 60;
    const amounts = amountsOn(line);
    if (!isUnder || (amounts.length && row.money) || row.more.length >= LONGEST_WRAP) {
      return false;
    }
    const { first, money, column, balance } = sortAmounts(amounts, columns);
    if (money) {
      Object.assign(row, { money, column, balance: balance && signed(balance) });
    }
    row.more.push(describe(line.words.slice(0, (first ?? amounts[0])?.start)).desc);
    last.line = line;
    return true;
  }
  /** Starts a transaction if the line begins with a date and says something. */
  function start(line: Line) {
    const date = dateAt(line.words, 0);
    if (!date) {
      return;
    }
    const posted = dateAt(line.words, date.length);
    const from = date.length + (posted?.length ?? 0);
    const amounts = amountsOn(line);
    const { first, money, column, balance } = sortAmounts(amounts, columns);
    const words = line.words.slice(from, (first ?? amounts[0])?.start);
    const { desc, kind } = describe(words);
    const isInTable = dateX !== null && Math.abs(line.words[0]!.x - dateX) < 5;
    if (
      !/[a-z]{2}/i.test(desc) ||
      NOT_A_ROW.test(desc) ||
      EXCHANGE_RATE.test(line.text) ||
      (!money && !(columns.length && isInTable))
    ) {
      return;
    }
    const way = section === 'checks' ? 'out' : (section as Way | null);
    const row: Found = {
      date,
      desc,
      more: [],
      kind,
      money,
      column,
      section: way,
      balance: balance && signed(balance),
      descX: words[0]!.x,
    };
    dateX = line.words[0]!.x;
    rows.push(row);
    last = { row, line };
  }

  lines.forEach((line, index) => {
    const header = headerAt(lines, index);
    if (header) {
      finish();
      columns = header;
      if (section === 'other' && /descri|merchant|detail|payee|transaction/i.test(line.text)) {
        section = null;
      }
      return;
    }
    const startsWithDate = !!dateAt(line.words, 0);
    if (!startsWithDate && wrap(line)) {
      return;
    }
    if (!startsWithDate && !amountsOn(line).length) {
      const next = sectionOf(line, isCard);
      if (next !== undefined) {
        finish();
        section = next;
      }
      return;
    }
    finish();
    const checks = section === 'checks' ? checksOn(line) : [];
    if (checks.length) {
      rows.push(...checks);
    } else if (section !== 'other') {
      start(line);
    }
  });
  finish();
  return { rows: rows.filter((r) => r.money!.size), unreadable };
}

/* ---------- which way the money went ---------- */

/** By how much a running balance changed, for lines that say nothing else. */
function balanceSteps(rows: Found[], start: number | undefined) {
  const steps = new Map<Found, number>();
  let before = start ?? null;
  for (const row of rows) {
    if (row.balance !== null && before !== null) {
      const step = roundCents(row.balance - before);
      if (Math.abs(step) === row.money!.size) {
        steps.set(row, Math.sign(step));
      }
    }
    before = row.balance;
  }
  return steps;
}

/** Money in is positive. Lines that say nothing count as `unmarked`; `minus` is what a minus sign means. */
function amountOf(row: Found, step: number | undefined, minus: number, unmarked: number) {
  const { size, mark } = row.money!;
  const way = (w: Way) => (w === 'in' ? 1 : -1);
  const direction =
    mark === 'CR' || mark === 'DR'
      ? way(mark === 'CR' ? 'in' : 'out')
      : row.column
        ? way(row.column)
        : (step ?? (mark ? (mark === '-' ? minus : -minus) : row.section ? way(row.section) : unmarked));
  return direction * size;
}

/** The amounts, read in the way that agrees with the statement's balances if there is one. */
function solve(rows: Found[], isCard: boolean, starts: number[], ends: number[]) {
  const steps = isCard ? new Map<Found, number>() : balanceSteps(rows, starts[0]);
  const hasMinus = rows.some((r) => r.money!.mark === '-');
  // cards write payments with a minus, bank accounts write spending with one
  const minus = isCard ? 1 : -1;
  const unmarked = !isCard && hasMinus ? 1 : -1;
  const readings = [
    [minus, unmarked],
    [minus, -unmarked],
    [-minus, unmarked],
    [-minus, -unmarked],
  ].map(([m, u]) => rows.map((row) => amountOf(row, steps.get(row), m!, u!)));
  let best = { amounts: readings[0]!, difference: null as number | null, end: ends[0] };
  for (const [index, amounts] of readings.entries()) {
    const change = sumBy(amounts, (a) => a) * (isCard ? -1 : 1);
    for (const start of starts) {
      for (const end of ends) {
        const difference = roundCents(Math.abs(start + change - end));
        if (difference === 0) {
          return { amounts, difference, end };
        }
        if (index === 0 && (best.difference === null || difference < best.difference)) {
          best = { amounts, difference, end };
        }
      }
    }
  }
  return best;
}

/* ---------- all together ---------- */

/** What banks write before the shop's name. It says what kind of transaction it is. */
const KIND_BEFORE =
  /^(?:(?:recurring |pin |pos |debit |visa |atm )*(?:card |debit )?(?:purchase|payment|withdrawal)(?: return| authorized)?(?: on)?(?: with pin)?) (?=\d\d\/\d\d\b)/i;
function toBankRow(row: Found, date: IsoDate, amount: number): BankRow {
  const full = [row.desc, ...row.more].filter(Boolean).join(' ');
  const type = full.match(KIND_BEFORE)?.[0].trim() ?? '';
  const desc = full.slice(type.length).trim();
  const withoutDate = type ? desc.replace(/^\d\d\/\d\d(\/\d\d(\d\d)?)?\s+/, '') : desc;
  const withoutCard = withoutDate.replace(/\s+card (ending in )?[x*]*\d{4}$/i, '');
  return { date, desc: withoutCard || full, kind: row.kind, type, amount: roundCents(amount) };
}

/** The transactions on a statement, or null if none were found. */
export function readStatement(lines: Line[], today = toIsoDate(new Date())): Statement | null {
  const isCard = isCardStatement(lines.map((l) => l.text).join('\n'));
  const { rows, unreadable } = findRows(lines, isCard);
  const closing = closingDate(lines);
  const dated = rows.flatMap((row) => {
    const date = toDate(row.date, closing ?? today);
    return date ? [{ row, date }] : [];
  });
  if (!dated.length) {
    return null;
  }
  const starts = balancesNamed(START, lines);
  const ends = balancesNamed(END, lines);
  const { amounts, difference, end } = solve(
    dated.map((d) => d.row),
    isCard,
    starts,
    ends,
  );
  const isCombined = !isCard && difference !== 0 && starts.length > 1 && ends.length > 1;
  return {
    rows: dated.map(({ row, date }, i) => toBankRow(row, date, amounts[i]!)),
    isSignKnown: true,
    balance: end === undefined || isCombined || !closing ? null : { amount: end, date: closing },
    unreadable: unreadable + rows.length - dated.length,
    difference,
    isCombined,
  };
}
