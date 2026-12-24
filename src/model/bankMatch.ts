/* Recognizes shops in a bank's descriptions, and transactions that are already logged. */
import { addDays } from '../lib/dates.ts';
import type { BankRow } from './bankFile.ts';
import type { Expense } from './types.ts';

/** What card readers and banks put in front of the shop's name. */
const PREFIX =
  /^(?:(?:pos|debit card|checkcard|check card|recurring|purchase|withdrawal|debit|visa|authorized on|\d[\d/]*)\s+)+|^(?:sq|tst|sp|py|pp|paypal)\s*\*\s*/i;
const SHORTEST_NAME = 4;
/** A card purchase reaches the bank up to this many days after you make it. */
const POSTING_DAYS = 4;

const withoutPrefix = (desc: string) =>
  desc.replace(/\s+/g, ' ').trim().replace(PREFIX, '').replace(PREFIX, '');

/** The shop without store numbers and the like, so that two visits look the same. */
export const shopKey = (desc: string) =>
  withoutPrefix(desc)
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^\p{L}\d]+/u)
    .filter((word) => word && !/\d/.test(word))
    .join(' ');

const startsWithName = (longer: string, name: string) =>
  name.length >= SHORTEST_NAME && longer.startsWith(`${name} `);
const isSameShop = (a: string, b: string) => !!a && (a === b || startsWithName(a, b) || startsWithName(b, a));

/** The bank's text made readable: no long reference numbers, and no shouting. */
export function tidyDescription(desc: string) {
  const text = withoutPrefix(desc)
    .replace(/\s?\S*(?:\d{5,}|[x*]{3,})\S*/gi, '')
    .trim();
  const readable = text || desc.trim();
  if (/\p{Ll}/u.test(readable)) {
    return readable;
  }
  return readable
    .toLowerCase()
    .replace(/(^|[\s*/-])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase())
    .replace(/ [a-z]{2}$/i, (state) => state.toUpperCase());
}

/** The newest expense at the same shop, with the name to use for this one. */
export function pastExpense(desc: string, newestFirst: Expense[]) {
  const key = shopKey(desc);
  const past = newestFirst.find((e) => isSameShop(key, shopKey(e.desc)));
  const isShorterName = !!past && startsWithName(key, shopKey(past.desc));
  return past ? { past, name: isShorterName ? past.desc : tidyDescription(desc) } : null;
}

/**
 * For each bank row, the logged expense it is a copy of. Each expense is used up once, so two equal coffees
 * on one day need two logged ones. The same day and shop goes before the same amount a few days apart.
 */
export function findLogged(rows: BankRow[], expenses: Expense[], accountId: string) {
  const free = new Set(expenses.filter((e) => !e.from || e.from === accountId));
  const found = new Map<BankRow, Expense>();
  const pass = (isMatch: (row: BankRow, expense: Expense) => boolean) => {
    for (const row of rows) {
      if (found.has(row)) {
        continue;
      }
      const size = Math.abs(row.amount);
      const match = [...free].find((e) => Math.abs(e.amt - size) < 0.005 && isMatch(row, e));
      if (match) {
        free.delete(match);
        found.set(row, match);
      }
    }
  };
  pass((row, e) => e.date === row.date && isSameShop(shopKey(row.desc), shopKey(e.desc)));
  pass((row, e) => e.date === row.date);
  pass((row, e) => e.date >= addDays(row.date, -POSTING_DAYS) && e.date <= addDays(row.date, POSTING_DAYS));
  return found;
}
