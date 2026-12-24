/* Reads an expense typed in one line, like "coffee 4.50 yesterday with visa". Whatever is not recognized stays in
   the description, where it can be seen and fixed. */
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
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
/** Dates further ahead than this are taken to be last year's. */
const FARTHEST_AHEAD = 31;
const MONTH = `(${MONTHS.join('|')})[a-z]*\\.?`;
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

type DateReader = [pattern: RegExp, read: (match: string[], today: IsoDate) => IsoDate | null];
const dateWords = (pattern: string) => new RegExp(`(?:^|\\s)(?:on\\s+)?${pattern}(?=\\s|,|$)`, 'i');
const DATES: DateReader[] = [
  [dateWords('today'), (_, today) => today],
  [dateWords('yesterday'), (_, today) => addDays(today, -1)],
  [dateWords('(\\d{1,2}) days? ago'), ([, n], today) => addDays(today, -Number(n))],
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

/** A price: one with $ or cents if there is any, else the last number. */
function takeAmount(text: string) {
  const found = [...text.matchAll(/(?:^|(?<=\s))[$=]?[\d.(][\d.,+*/()$-]*(?=\s|$)/g)]
    .filter((match) => !/^\d{1,2}\/\d{1,2}$/.test(match[0])) // a date that does not exist, or a half
    .map((match) => ({ match, amount: calculate(match[0].replace(/,$/, '')) }))
    .filter(({ amount }) => amount !== null && amount > 0);
  const best = found.findLast(({ match }) => /[$=]|\.\d{2}\b/.test(match[0])) ?? found.at(-1);
  return best
    ? { amount: roundCents(best.amount!), rest: without(text, best.match) }
    : { amount: null, rest: text };
}

const REFUND = /(?:^|\s)refund(?:ed)?(?:\s+(?:for|of|from))?(?=\s|$)/i;
const LOOSE_ENDS = /^(?:(?:for|at|on|-|,)\s+)+|(?:\s+(?:for|at|on|-)|\s*,)+$/gi;

export function readQuickEntry(text: string, today: IsoDate, accounts: Account[]): QuickEntry {
  let rest = text.replace(/\s+/g, ' ').trim();
  let date: IsoDate | null = null;
  for (const [pattern, read] of DATES) {
    const match = rest.match(pattern);
    date = match && read(match, today);
    if (date) {
      rest = without(rest, match!);
      break;
    }
  }
  const account = takeAccount(rest, accounts);
  const price = takeAmount(account.rest);
  const refund = price.rest.match(REFUND);
  const words = (refund ? without(price.rest, refund) : price.rest).replace(/\s+/g, ' ').trim();
  const desc = words.replace(LOOSE_ENDS, '').trim() || (refund ? 'Refund' : '');
  return {
    desc: desc.charAt(0).toUpperCase() + desc.slice(1),
    amount: price.amount,
    date,
    from: account.from,
    isRefund: !!refund,
  };
}
