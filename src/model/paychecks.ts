import { roundCents, sumBy } from '../lib/numbers.ts';
import type { Paycheck, PaycheckTemplate, SplitPart } from './types.ts';

/** A split in plain amounts, for a check of this size. */
export const splitAmounts = (split: SplitPart[] | undefined, net: number) =>
  (split ?? []).map((part) => ({
    to: part.to,
    amt: part.pct != null ? roundCents((net * part.pct) / 100) : (part.amt ?? 0),
  }));

/** A split field to spread into a paycheck, left out when there is none. */
export const withSplit = (split: SplitPart[]) => (split.length ? { split } : {});

/** How much of a logged paycheck went into one account. */
export function amountPaidTo(paycheck: Paycheck, accountId: string) {
  const split = paycheck.split ?? [];
  const parts = sumBy(split, (part) => (part.to === accountId ? (part.amt ?? 0) : 0));
  const rest = paycheck.to === accountId ? paycheck.net - sumBy(split, (part) => part.amt ?? 0) : 0;
  return parts + rest;
}

export const paidAccountIds = (paycheck: PaycheckTemplate) => [
  paycheck.to,
  ...(paycheck.split ?? []).map((part) => part.to),
];

export interface PayAmounts {
  gross: number;
  tax: number;
  ded: number;
  net: number;
}
/**
 * Works out the amount that was not typed, so that gross − taxes − deductions = take-home.
 * `known` is which of taxes and take-home the person gave us; the other one follows.
 */
export function fillPaycheck(
  changed: keyof PayAmounts,
  { gross, tax, ded, net }: PayAmounts,
  known: 'tax' | 'net' | null,
): { tax: number } | { net: number } | null {
  const follow = changed === 'tax' ? 'net' : changed === 'net' || (known === 'net' && net) ? 'tax' : 'net';
  if (!gross || (follow === 'net' && !tax && !ded && !net)) {
    return null;
  }
  const rest = (taken: number) => Math.max(0, roundCents(gross - ded - taken));
  return follow === 'tax' ? { tax: rest(net) } : { net: rest(tax) };
}
