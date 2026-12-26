/* Recognizes shops in a bank's descriptions, and transactions that are already logged. */
import { addDays } from '../lib/dates.ts';
import type { BankRow } from './bankFile.ts';
import { nameOfPay } from './moneyIn.ts';
import { amountPaidTo, paidAccountIds } from './paychecks.ts';
import type { Expense, IsoDate, Records } from './types.ts';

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
export const isSameShop = (a: string, b: string) =>
  !!a && (a === b || startsWithName(a, b) || startsWithName(b, a));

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

const NOT_A_REFUND = /\btax\b|payment|autopay|thank you|\b(pymts?|pmts?|e-?pay|bill ?pay)\b/i;
const REFUND = /\b(refund|return|returns|reversal|reversed|cash ?back|(statement|merchandise) credit)\b/i;
const OTHER_MONEY_IN =
  /transfer|xfer|payroll|salary|direct dep|deposit|interest|dividend|loan|\b(ach|check)\b/i;
/** Whether money that came in is a refund. A shop you know giving money back to a card is sure to be one. */
export function refundChance({ desc, kind, type }: BankRow, isCard: boolean, isKnownShop: boolean) {
  const text = `${desc} ${kind} ${type}`.replaceAll('_', ' ');
  if (NOT_A_REFUND.test(text)) {
    return 'none';
  }
  if (REFUND.test(text)) {
    return 'sure';
  }
  if (OTHER_MONEY_IN.test(text) || !(isCard || isKnownShop)) {
    return 'none';
  }
  return isCard && isKnownShop ? 'sure' : 'maybe';
}

/** The newest expense at the same shop, with the name to use for this one. */
export function pastExpense(desc: string, newestFirst: Expense[]) {
  const key = shopKey(desc);
  const past = newestFirst.find((e) => isSameShop(key, shopKey(e.desc)));
  const isShorterName = !!past && startsWithName(key, shopKey(past.desc));
  return past ? { past, name: isShorterName ? past.desc : tidyDescription(desc) } : null;
}

/** Something logged, as the statement of one account shows it. */
export interface Logged {
  id: string;
  date: IsoDate;
  desc: string;
  /** What left the account; below zero for what came in. */
  amt: number;
  income?: 'pay' | 'extra';
}
/** Everything logged that a statement of this account could list. */
export function loggedFor(accountId: string, { exp, pay, owed }: Pick<Records, 'exp' | 'pay' | 'owed'>) {
  const isHere = (id: string | undefined) => !id || id === accountId;
  const list: Logged[] = exp.filter((e) => isHere(e.from) && !(e.to && e.to === accountId));
  for (const e of exp) {
    if (e.to && e.to === accountId) {
      list.push({ id: e.id, date: e.date, desc: e.desc, amt: -e.amt });
    }
  }
  for (const p of pay) {
    const isUntracked = !paidAccountIds(p).some(Boolean);
    const amount = isUntracked ? p.net : amountPaidTo(p, accountId);
    if (amount) {
      const income = p.extra ? 'extra' : 'pay';
      list.push({ id: p.id, date: p.date, desc: nameOfPay(p), amt: -amount, income });
    }
  }
  for (const o of owed) {
    if (o.paid && o.paidDate && isHere(o.to)) {
      list.push({ id: o.id, date: o.paidDate, desc: `${o.who} paid you back`, amt: -o.amt });
    }
  }
  return list;
}

/** A purchase, or money sent, reaches the bank up to this many days away from the day you logged. */
export const isNearby = (a: IsoDate, b: IsoDate) =>
  a >= addDays(b, -POSTING_DAYS) && a <= addDays(b, POSTING_DAYS);

/**
 * For each bank row, the logged entry it is a copy of. Each entry is used up once, so two equal coffees on one day
 * need two logged ones. The same day and shop goes before the same amount a few days apart, and that before what
 * `isAlike` says is the same thing with another amount.
 */
export function findLogged(
  rows: BankRow[],
  logged: Logged[],
  isAlike: (row: BankRow, entry: Logged) => boolean = () => false,
) {
  const free = new Set(logged);
  const found = new Map<BankRow, Logged>();
  const pass = (isMatch: (row: BankRow, entry: Logged) => boolean) => {
    for (const row of rows) {
      if (found.has(row)) {
        continue;
      }
      const match = [...free].find((e) => isMatch(row, e));
      if (match) {
        free.delete(match);
        found.set(row, match);
      }
    }
  };
  const isEqual = (row: BankRow, e: Logged) => Math.abs(e.amt - row.amount) < 0.005;
  pass((row, e) => isEqual(row, e) && e.date === row.date && isSameShop(shopKey(row.desc), shopKey(e.desc)));
  pass((row, e) => isEqual(row, e) && e.date === row.date);
  pass((row, e) => isEqual(row, e) && isNearby(e.date, row.date));
  pass((row, e) => row.amount < 0 && isNearby(e.date, row.date) && isAlike(row, e));
  return found;
}
