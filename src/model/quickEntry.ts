/* Reads what is typed under "What was it?", which may be a whole line, like "coffee 4.50 yesterday with visa".
   Whatever is not recognized stays in the description, where it can be seen and fixed. */
import { calculate } from '../lib/arithmetic.ts';
import { MONTHS, addDays, isIsoDate, parseDate, yearOf } from '../lib/dates.ts';
import { roundCents } from '../lib/numbers.ts';
import type { Account, IsoDate } from './types.ts';

export interface QuickEntry {
  desc: string;
  amount: number | null;
  date: IsoDate | null;
  /** The account's id. */
  from: string | null;
  isRefund: boolean;
  /** The amount was written as money: with $, cents or =. A plain number can also be part of a name. */
  isSure: boolean;
}
/** What was filled in by hand, and so is not looked for. */
export type Given = Partial<Record<'amount' | 'date' | 'from' | 'isRefund', boolean>>;

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
/** Dates further ahead than this are taken to be last year's. */
const FARTHEST_AHEAD = 31;
const MONTH =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const YEAR = ',?\\s+(20\\d\\d)';
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?';
/** Short day names and 12/20 are also words and sums, so they need "on", or an end or the amount beside them. */
const ALONE = '(?=\\s*$|\\s+\\$?\\d)';

const isoOf = (year: number, month: number, day: number) =>
  `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
/** The day in the year that makes sense: just ahead, or the last time it was. */
function nearestDate(month: number, day: number, today: IsoDate): IsoDate | null {
  const year = Number(yearOf(today));
  const latest = addDays(today, FARTHEST_AHEAD);
  const dates = [year + 1, year, year - 1].map((y) => isoOf(y, month, day));
  return dates.find((date) => isIsoDate(date) && date <= latest) ?? null;
}
function lastWeekday(name: string, isLast: boolean, today: IsoDate): IsoDate {
  const weekday = WEEKDAYS.findIndex((w) => w.startsWith(name.toLowerCase().slice(0, 3)));
  const back = (parseDate(today).getDay() - weekday + 7) % 7;
  return addDays(today, -(back || (isLast ? 7 : 0)));
}
const monthNumber = (name: string) =>
  MONTHS.findIndex((m) => m.toLowerCase() === name.toLowerCase().slice(0, 3)) + 1;

/** A date with its year, if the year can be meant. */
function dateIn(year: string, month: number, day: string, today: IsoDate): IsoDate | null {
  const full = year.length === 2 ? `20${year}` : year;
  const date = isoOf(Number(full), month, Number(day));
  return isIsoDate(date) && Math.abs(Number(full) - Number(yearOf(today))) <= 5 ? date : null;
}

type DateReader = [
  pattern: RegExp,
  read: (match: string[], today: IsoDate) => IsoDate | null,
  /** The year could also be the price, so there has to be another number. */
  needsPrice?: true,
];
const dateWords = (pattern: string) => new RegExp(`(?:^|\\s)(?:on\\s+)?${pattern}(?=\\s|,|$)`, 'i');
const DATES: DateReader[] = [
  [dateWords('today'), (_, today) => today],
  [dateWords('yesterday'), (_, today) => addDays(today, -1)],
  [dateWords('(\\d{1,2}) days? ago'), ([, n], today) => addDays(today, -Number(n))],
  [dateWords('(20\\d\\d)-(\\d{1,2})-(\\d{1,2})'), ([, y, m, d], today) => dateIn(y!, Number(m), d!, today)],
  [
    dateWords('(\\d{1,2})/(\\d{1,2})/(\\d{4}|\\d{2})'),
    ([, m, d, y], today) => dateIn(y!, Number(m), d!, today),
  ],
  [
    dateWords(`${MONTH}\\s+${DAY}${YEAR}`),
    ([, m, d, y], today) => dateIn(y!, monthNumber(m!), d!, today),
    true,
  ],
  [
    dateWords(`${DAY}\\s+${MONTH}${YEAR}`),
    ([, d, m, y], today) => dateIn(y!, monthNumber(m!), d!, today),
    true,
  ],
  [dateWords(`${MONTH}\\s+${DAY}`), ([, m, d], today) => nearestDate(monthNumber(m!), Number(d), today)],
  [dateWords(`${DAY}\\s+${MONTH}`), ([, d, m], today) => nearestDate(monthNumber(m!), Number(d), today)],
  [
    dateWords(`(last\\s+)?(${WEEKDAYS.join('|')})`),
    ([, last, name], today) => lastWeekday(name!, !!last, today),
  ],
  [
    new RegExp(
      `(?:^|\\s)(?:(?:on|(last))\\s+(sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)(?=\\s|$)|(sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)${ALONE})`,
      'i',
    ),
    ([, last, name, alone], today) => lastWeekday((name ?? alone)!, !!last, today),
  ],
  [
    new RegExp(
      `(?:^|(?:^|\\s)on\\s+)(\\d{1,2})/(\\d{1,2})(?=\\s)|(?:^|\\s)(?:on\\s+)?(\\d{1,2})/(\\d{1,2})${ALONE}`,
      'i',
    ),
    ([, m, d, m2, d2], today) => nearestDate(Number(m ?? m2), Number(d ?? d2), today),
  ],
];

/** Takes the first match out of the text. */
const without = (text: string, match: RegExpMatchArray) =>
  `${text.slice(0, match.index)} ${text.slice(match.index! + match[0].length)}`;

/** The account meant by "with visa": its name, or words only one account has. */
function takeAccount(text: string, accounts: Account[]) {
  for (const match of text.matchAll(/(?:^|\s)(?:with|on|from|using|via)\s+/gi)) {
    const start = match.index + match[0].length;
    const words = text.slice(start).split(/\s+/);
    for (let count = Math.min(words.length, 5); count > 0; count--) {
      const said = words.slice(0, count).join(' ');
      const key = said.toLowerCase();
      const found =
        accounts.filter((a) => a.name.toLowerCase() === key).length === 1
          ? accounts.filter((a) => a.name.toLowerCase() === key)
          : accounts.filter((a) => ` ${a.name.toLowerCase()} `.includes(` ${key} `));
      if (key.length > 2 && found.length === 1) {
        return {
          from: found[0]!.id,
          rest: `${text.slice(0, match.index)} ${text.slice(start + said.length)}`,
        };
      }
    }
  }
  return { from: null, rest: text };
}

const WRITTEN_AS_MONEY = /[$=]|\.\d{2}\b/;
/** A price: one with $ or cents if there is any, else the last number. */
function takeAmount(text: string) {
  const found = [...text.matchAll(/(?:^|(?<=\s))[$=]?[\d.(][\d.,+*/()$-]*(?=\s|$)/g)]
    .filter((match) => !/^\d+(\/\d+|(-\d+){2,}|(\/\d+){2,})$/.test(match[0])) // a date that does not exist, or a half
    .map((match) => ({ match, amount: calculate(match[0].replace(/,$/, '')) }))
    .filter(({ amount }) => amount !== null && amount > 0);
  const best = found.findLast(({ match }) => WRITTEN_AS_MONEY.test(match[0])) ?? found.at(-1);
  return best
    ? {
        amount: roundCents(best.amount!),
        rest: without(text, best.match),
        isSure: WRITTEN_AS_MONEY.test(best.match[0]),
      }
    : { amount: null, rest: text, isSure: false };
}

const REFUND = /(?:^|\s)refund(?:ed)?(?:\s+(?:for|of|from))?(?=\s|$)/i;
const LOOSE_ENDS = /^(?:(?:for|at|on|-|,)\s+)+|(?:\s+(?:for|at|on|-)|\s*,)+$/gi;

const oneSpace = (text: string) => text.replace(/\s+/g, ' ').trim();
const startsUpper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function readQuickEntry(
  text: string,
  today: IsoDate,
  accounts: Account[],
  given: Given = {},
): QuickEntry {
  let rest = oneSpace(text);
  let date: IsoDate | null = null;
  for (const [pattern, read, needsPrice] of given.date ? [] : DATES) {
    const match = rest.match(pattern);
    const isDate = match && (!needsPrice || takeAmount(without(rest, match)).amount !== null);
    date = isDate ? read(match, today) : null;
    if (date) {
      rest = without(rest, match!);
      break;
    }
  }
  const account = given.from ? { from: null, rest } : takeAccount(rest, accounts);
  const price = takeAmount(account.rest);
  const refund = given.isRefund ? null : price.rest.match(REFUND);
  const words = oneSpace(refund ? without(price.rest, refund) : price.rest);
  const desc = words.replace(LOOSE_ENDS, '').trim() || (refund ? 'Refund' : '');
  return {
    desc: startsUpper(desc),
    amount: price.amount,
    date,
    from: account.from,
    isRefund: !!refund,
    isSure: price.isSure,
  };
}

/** Clear even in a name, as long as they are at one end of it. */
const DAYS_BACK = /^(?:yesterday|(\d{1,2}) days? ago)(?=\s)|\s(?:yesterday|(\d{1,2}) days? ago)$/i;
const REFUND_OUTSIDE = /^refund(?:ed)?(?:\s+(?:for|of|from))?(?=\s)|\srefund(?:ed)?$/i;

/** Reads the box for the description. "Route 66" and "Black Friday" are names, so a plain number only counts after
   something already known, and most dates and accounts only next to an amount. */
export function readDescription(
  text: string,
  today: IsoDate,
  accounts: Account[],
  { isKnown, given = {} }: { isKnown: (name: string) => boolean; given?: Given },
): QuickEntry {
  const typed = oneSpace(text);
  if (!given.amount && !isKnown(typed)) {
    const line = readQuickEntry(typed, today, accounts, given);
    if (line.amount !== null && (line.isSure || isKnown(line.desc))) {
      return line;
    }
  }
  const back = given.date ? null : typed.match(DAYS_BACK);
  const undated = back ? oneSpace(without(typed, back)) : typed;
  const refund = given.isRefund ? null : undated.match(REFUND_OUTSIDE);
  const desc = refund ? oneSpace(without(undated, refund)) : undated;
  return {
    desc: back || refund ? startsUpper(desc) : typed,
    amount: null,
    date: back ? addDays(today, -Number(back[1] ?? back[2] ?? 1)) : null,
    from: null,
    isRefund: !!refund,
    isSure: false,
  };
}
