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
  /** False if the lines have no year and the statement does not clearly say when it closed. */
  isYearKnown: boolean;
  /** False if nothing tells money in from money out for sure. */
  isWayKnown: boolean;
}

type Way = 'in' | 'out';
type Role = Way | 'amount' | 'balance' | 'kind' | 'number';
interface Column {
  role: Role;
  x: number;
  right: number;
}
/** What the heading above a line says about it. */
type Section = Way | 'checks' | null;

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
function headerAt(lines: Line[], index: number): { columns: Column[]; dateX: number } | null {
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
  const dateX = line.words.find((w) => /^dates?\b/i.test(w.text))!.x;
  if (columns.some(isAmountColumn)) {
    return { columns, dateX };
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
  return wide.some(isAmountColumn) ? { columns: [...columns, ...wide], dateX } : null;
}
/** The upper half of column names that take two lines, such as "Deposits/  Withdrawals/". */
function isUpperHeader(lines: Line[], index: number) {
  const line = lines[index]!;
  const next = lines[index + 1];
  const isApart = line.words.some((w, i) => i > 0 && w.x - line.words[i - 1]!.right > line.height);
  return (
    !!next &&
    next.y - line.y < 2 * line.height &&
    isApart &&
    columnsIn(line.words, line.height).filter(isMoneyColumn).length >= 2 &&
    !!headerAt(lines, index + 1)
  );
}

const LONGEST_HEADING = 10;
const DAILY_BALANCES = /daily .*balance|balance (summary|by date)/i;
const MONEY_IN = /\b(deposits?|additions|credits?|refunds?|returns?|interest (paid|earned))\b/i;
const MONEY_OUT =
  /\b(withdrawals?|purchases?|debits?|subtractions|deductions|fees?|interest charged|charges|cash advances?|checks)\b/i;
/** What a heading says about the lines under it; undefined if this is not a heading. */
function sectionOf({ text, words }: Line, isCard: boolean): Section | undefined {
  if (words.length > LONGEST_HEADING || /[.!?]$/.test(text) || !/^["(*]?[A-Z]/.test(text)) {
    return undefined;
  }
  if (DAILY_BALANCES.test(text)) {
    return null;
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
  /payment due date/i,
  /credit (limit|line)/i,
  /cash advance/i,
];
/** Whether this is a card, and whether its own balances say so. Bank statements advertise cards too. */
function cardOrBank(lines: Line[]) {
  const isCard = balancesNamed(/\b(new balance(?! transfer)|minimum payment)/i, lines).length > 0;
  const isBank = balancesNamed(/\b(beginning|opening|ending)( \w+)? balance\b/i, lines).length > 0;
  if (isCard !== isBank) {
    return { isCard, isSure: true };
  }
  const text = lines.map((l) => l.text).join('\n');
  return { isCard: CARD_WORDS.filter((word) => word.test(text)).length >= 2, isSure: false };
}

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

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const YEAR = '(?:20\\d\\d|\\d\\d)(?!\\d)';
const DAY = `(?:${MONTH} ?\\d{1,2}(?!\\d)|\\d{1,2}/\\d{1,2}(?![\\d/]))`;
const FULL_DATE = `(?:${MONTH} ?\\d{1,2},? ?20\\d\\d|\\d{1,2}/\\d{1,2}/${YEAR}|\\d{1,2}-\\d{1,2}-${YEAR}|20\\d\\d-\\d\\d-\\d\\d)`;
const RANGE = new RegExp(`(${FULL_DATE}|${DAY}) ?(?:-|to|through|thru) ?(${FULL_DATE})`, 'gi');
const SINGLE = new RegExp(`\\b${FULL_DATE}`, 'gi');
const CLOSING =
  /\b(clos(ing|es)|statement (date|end\w*|period)|billing (period|cycle)|period ending|ending balance)\b/i;
const LONGEST_PERIOD = 100;

/** The date written in a piece of text that holds nothing else. */
function readDate(text: string, latest: IsoDate): IsoDate | null {
  const spaced = text.replace(/([a-z.])(\d)/i, '$1 $2').replace(/,(\d)/, ', $1');
  const words = spaced.split(' ').map((word) => ({ text: word, x: 0, right: 0 }));
  const date = dateAt(words, 0);
  return date && toDate(date, latest);
}
/** The day the statement was made up to. It is only a guess if nothing on the statement calls it that. */
function closingDate(lines: Line[], today: IsoDate): { date: IsoDate; isSure: boolean } | null {
  const newest = addDays(today, 7);
  const isPast = (date: IsoDate | null): date is IsoDate => !!date && date <= newest;
  const periods: IsoDate[] = [];
  const named: IsoDate[] = [];
  const others: IsoDate[] = [];
  for (const { text } of lines) {
    let hasPeriod = false;
    for (const [, from, to] of text.matchAll(RANGE)) {
      const end = readDate(to!, '');
      const start = end && readDate(from!, end);
      if (isPast(end) && start && start < end && addDays(start, LONGEST_PERIOD) >= end) {
        (CLOSING.test(text) ? named : periods).push(end);
        hasPeriod = true;
      }
    }
    if (!hasPeriod) {
      const dates = [...text.matchAll(SINGLE)].map(([date]) => readDate(date, '')).filter(isPast);
      (CLOSING.test(text) && !/due/i.test(text) ? named : others).push(...dates);
    }
  }
  const sure = named[0] ?? periods[0];
  const date = sure ?? others[0];
  return date ? { date, isSure: !!sure } : null;
}

const START = /\b(beginning|previous|opening|starting|prior|last)( \w+)? balance\b/i;
const END = /\b(ending|new|closing)( \w+)? balance\b(?! transfer)/i;
const signed = ({ size, mark }: Money) => (mark === '-' || mark === 'DR' ? -size : size);
/** The amounts next to or right under a label such as "New balance". */
function balancesNamed(label: RegExp, lines: Line[]): number[] {
  const found: number[] = [];
  lines.forEach((line, index) => {
    const match = line.text.match(label);
    // lists of daily balances have the same words
    if (!match || /\bdaily\b/i.test(line.text)) {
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
    if (/^date/i.test(line.text)) {
      return;
    }
    const under = lines
      .slice(index + 1, index + 4)
      .filter((l) => l.page === line.page && l.y - line.y < 2.5 * line.height)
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
/** A heading starts at most this far to the right of the dates. */
const HEADING_REACH = 100;
const LONGEST_WRAP = 2;

const distance = (a: Column | Money, b: Column | Money) =>
  Math.min(Math.abs(a.right - b.right), Math.abs(a.x - b.x), Math.abs(a.x + a.right - b.x - b.right) / 2);

/** Which of the amounts on a line is the transaction's, and which the balance after it. */
function sortAmounts(all: Money[], columns: Column[], words: Word[]) {
  const moneyColumns = columns.filter(isMoneyColumn);
  if (!moneyColumns.length) {
    // an amount inside the shop's text is not the one that was paid
    const lastWord = words.findLastIndex((w) => /[a-z]{2}/i.test(w.text) && !/\d(cr|dr)$/i.test(w.text));
    const after = all.filter((m) => m.end > lastWord);
    const own = after.length ? after : all;
    // foreign money is often listed before the dollars
    const isForeign = own.length > 1 && !own[0]!.hasDollar && own[1]!.hasDollar;
    const amounts = isForeign ? own.slice(1) : own;
    const [first, second] = amounts;
    return { first, last: amounts.at(-1), money: first ?? null, column: null, balance: second ?? null };
  }
  const placed = all.flatMap((money) => {
    const [nearest] = moneyColumns
      .map((column) => ({ column, away: distance(column, money) }))
      .sort((a, b) => a.away - b.away);
    return nearest!.away <= COLUMN_REACH ? [{ money, ...nearest! }] : [];
  });
  const own = placed.filter((p) => p.column.role !== 'balance').sort((a, b) => a.away - b.away);
  // banks with two columns may write 0.00 in the other one
  const chosen = own.find((p) => p.money.size) ?? own[0];
  const role = chosen?.column.role;
  return {
    /** Where the description ends. */
    first: placed.find((p) => p === chosen || p.column !== chosen?.column)?.money,
    last: placed.at(-1)?.money,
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
  let moneyRight = 0;
  /** The transaction whose text may go on in the next line. */
  let last: { row: Found; line: Line } | null = null;

  const finish = () => {
    if (last?.row.money) {
      moneyRight = last.row.money.right;
    } else if (last) {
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
    const { first, money, column, balance } = sortAmounts(amounts, columns, line.words);
    if (money) {
      Object.assign(row, { money, column, balance: balance && signed(balance) });
    }
    row.more.push(describe(line.words.slice(0, (first ?? amounts[0])?.start)).desc);
    last.line = line;
    return true;
  }
  /** Starts a transaction if the line has a date, its own or the one above, and says something. */
  function start(line: Line, above?: Found) {
    const own = above ? null : dateAt(line.words, 0);
    const date = above?.date ?? own;
    if (!date) {
      return false;
    }
    const isAlike = (word?: Word) =>
      /[/-]/.exec(word?.text ?? '')?.[0] === /[/-]/.exec(line.words[0]!.text)?.[0];
    const second = own && isAlike(line.words[own.length]) ? dateAt(line.words, own.length) : null;
    const from = (own?.length ?? 0) + (second?.length ?? 0);
    const amounts = amountsOn(line);
    const { first, last: end, money, column, balance } = sortAmounts(amounts, columns, line.words);
    let words = line.words.slice(from, (first ?? amounts[0])?.start);
    if (!words.length && end) {
      words = line.words.slice(end.end); // some put the amount before the text
    }
    const { desc, kind } = describe(words);
    const isInTable = columns.length > 0 && dateX !== null && Math.abs(line.words[0]!.x - dateX) < 15;
    const isRow = /[a-z]{2}/i.test(desc) || /^\d+-\d+\b/.test(desc);
    const mayHaveAmount = isInTable || /\d\.\d\d(?![\d%])/.test(line.text);
    if (!isRow || NOT_A_ROW.test(desc) || EXCHANGE_RATE.test(line.text) || (!money && !mayHaveAmount)) {
      return false;
    }
    const row: Found = {
      date,
      desc,
      more: [],
      kind,
      money,
      column,
      section: section === 'checks' ? 'out' : section,
      balance: balance && signed(balance),
      descX: words[0]!.x,
    };
    dateX = own ? line.words[0]!.x : dateX;
    rows.push(row);
    last = { row, line };
    return true;
  }
  /** Some banks print the date only once for several transactions. */
  function startUnderSameDate(line: Line) {
    const above = rows.at(-1);
    const isBelow =
      above && Math.abs(line.words[0]!.x - above.descX) < 6 && line.words[0]!.x > (dateX ?? 0) + 5;
    const isInColumn = amountsOn(line).some((m) => Math.abs(m.right - moneyRight) < 3);
    return !!isBelow && isInColumn && columns.length > 0 && start(line, above);
  }

  lines.forEach((line, index) => {
    const header = headerAt(lines, index);
    if (header) {
      finish();
      columns = header.columns;
      dateX = header.dateX;
      return;
    }
    const startsWithDate = !!dateAt(line.words, 0);
    if (!startsWithDate && wrap(line)) {
      return;
    }
    if (!startsWithDate && !amountsOn(line).length) {
      // boxes beside the table have headings too
      const isBeside = dateX !== null && line.words[0]!.x > dateX + HEADING_REACH;
      const above = lines[index - 1];
      const isMoreText =
        above?.page === line.page &&
        line.y - above.y < 1.9 * line.height &&
        Math.abs(line.words[0]!.x - (rows.at(-1)?.descX ?? Infinity)) < 6;
      const next =
        isBeside || isMoreText || isUpperHeader(lines, index) ? undefined : sectionOf(line, isCard);
      if (next !== undefined) {
        finish();
        section = next;
      }
      return;
    }
    finish();
    const checks = section === 'checks' ? checksOn(line) : [];
    if (checks.length) {
      // the list may repeat checks that are among the transactions
      const isNew = (check: Found) =>
        !rows.some(
          (r) =>
            r.money?.size === check.money!.size &&
            r.date.day === check.date.day &&
            r.date.month === check.date.month &&
            /check/i.test(r.desc),
        );
      rows.push(...checks.filter(isNew));
    } else if (startsWithDate || !startUnderSameDate(line)) {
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
  const [start] = starts;
  const [end] = ends;
  const offBy = (amounts: number[]) =>
    start === undefined || end === undefined
      ? null
      : roundCents(Math.abs(start + sumBy(amounts, (a) => a) * (isCard ? -1 : 1) - end));
  const readings = [
    [minus, unmarked],
    [minus, -unmarked],
    [-minus, unmarked],
    [-minus, -unmarked],
  ].map(([m, u]) => {
    const amounts = rows.map((row) => amountOf(row, steps.get(row), m!, u!));
    return { amounts, difference: offBy(amounts), end, steps: steps.size };
  });
  return readings.find((r) => r.difference === 0) ?? readings[0]!;
}

const SAYS_IN = /payroll|salary|direct dep|\bdeposit\b|interest paid|thank you|refund|autopay payment/i;
const SAYS_OUT = /\bpurchase|withdrawal|\bfee\b|\bcheck \d|interest charge|\bpos\b/i;
/** Whether what the lines say fits the way they were read: above zero if so, below if it is the reverse. */
const wordingFits = (rows: Found[], amounts: number[]) =>
  rows.reduce((fit, row, i) => {
    const text = [row.desc, ...row.more].join(' ');
    const way = Number(SAYS_IN.test(text)) - Number(SAYS_OUT.test(text));
    return fit + way * Math.sign(amounts[i]!);
  }, 0);

/* ---------- all together ---------- */

/** What banks write before the shop's name. It says what kind of transaction it is. */
const KIND_BEFORE =
  /^(?:(?:recurring |pin |pos |debit |visa |atm )*(?:card |debit )?(?:purchase|payment|withdrawal)(?: return| authorized)?(?: on)?(?: with pin)?) (?=\d\d\/\d\d\b)/i;
function toBankRow(row: Found, date: IsoDate, amount: number): BankRow {
  const full = [row.desc, ...row.more].filter(Boolean).join(' ');
  const type = full.match(KIND_BEFORE)?.[0].trim() ?? '';
  const desc = full.slice(type.length).trim();
  const withoutDate = type ? desc.replace(/^\d\d\/\d\d(\/\d\d(\d\d)?)?\s+/, '') : desc;
  const withoutCashBack = withoutDate.replace(/\s+\d%\s+\$\d+\.\d\d$/, '');
  const withoutCard = withoutCashBack.replace(/\s+card (ending in )?[x*]*\d{4}$/i, '');
  return { date, desc: withoutCard || full, kind: row.kind, type, amount: roundCents(amount) };
}

function readAs(lines: Line[], isCard: boolean, closing: IsoDate) {
  const { rows, unreadable } = findRows(lines, isCard);
  const dated = rows.flatMap((row) => {
    const date = toDate(row.date, closing);
    return date ? [{ row, date }] : [];
  });
  const starts = balancesNamed(START, lines);
  const ends = balancesNamed(END, lines);
  const kept = dated.map((d) => d.row);
  const { amounts, difference, end, steps } = solve(kept, isCard, starts, ends);
  // a running balance is as good as proof, and only bank accounts have one
  const hasProof = steps >= 2;
  return {
    dated,
    amounts,
    difference,
    end,
    hasProof,
    fit: wordingFits(kept, amounts) + (hasProof ? kept.length : 0),
    unreadable: unreadable + rows.length - dated.length,
    isCombined: !isCard && (starts.length > 1 || ends.length > 1),
  };
}

/** The transactions on a statement, or null if none were found. */
export function readStatement(lines: Line[], today = toIsoDate(new Date())): Statement | null {
  const closing = closingDate(lines, today);
  const latest = closing?.date ?? today;
  const kind = cardOrBank(lines);
  const guess = readAs(lines, kind.isCard, latest);
  // both ways can add up, with money in and out the other way round
  const other = readAs(lines, !kind.isCard, latest);
  const isDoubtful = !kind.isSure || guess.fit < 0 || other.hasProof;
  const best = isDoubtful && other.fit > guess.fit ? other : guess;
  const { dated, amounts, difference, end, unreadable, isCombined } = best;
  if (!dated.length) {
    return null;
  }
  return {
    rows: dated.map(({ row, date }, i) => toBankRow(row, date, amounts[i]!)),
    isSignKnown: true,
    balance: end === undefined || isCombined || !closing?.isSure ? null : { amount: end, date: closing.date },
    unreadable,
    difference: isCombined ? null : difference,
    isCombined,
    isYearKnown: !!closing?.isSure || dated.every(({ row }) => row.date.year !== null),
    isWayKnown: best.fit > 0 || (kind.isSure && best.fit === 0),
  };
}
